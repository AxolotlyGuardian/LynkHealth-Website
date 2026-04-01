import { useState, useRef, useEffect } from "react";
import { useRoute, Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { queryClient } from "@/lib/queryClient";
import { adminFetch, getAdminUser } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Heart, Pill, AlertTriangle, Activity, Shield, ClipboardList, Clock, FileText, Plus, Trash2, Edit, Home, Truck, Zap, ShieldAlert, Apple, CheckCircle2, XCircle, HelpCircle, MinusCircle, Save, RefreshCw, ClipboardCheck, ScrollText, UserCheck, MessageSquare, Pin, Send, X, Syringe, FlaskConical, Stethoscope, Scissors, Download, Pencil, ChevronDown, ChevronUp, FolderOpen, Upload, Stamp, NotebookPen, Search, Phone, PhoneOff, Mic, MicOff, PhoneCall, Target, ChevronRight, Calendar, CloudDownload, CreditCard, TrendingUp, ClipboardCheck as ClipboardCheckIcon, ListTodo } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useVoice } from "@/components/voice/VoiceProvider";
import { PatientContactPanel } from "@/components/voice/PatientContactPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import type { Patient, PatientCondition, PatientMedication, PatientAllergy, PatientVital, PatientInsurance, ProgramEnrollment, CarePlan, TimeLog, SdohAssessment, AcpRecord, SmartGoal, PatientScoreHistory, PatientCoa, PatientNeed } from "@shared/schema";
import { COA_OUTCOME_STATUSES, COA_TYPES, PATIENT_NEED_STATUSES, PATIENT_NEED_TYPES } from "@shared/schema";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, ReferenceLine, ReferenceArea } from "recharts";
import { insertPatientConditionSchema, insertPatientMedicationSchema, insertPatientAllergySchema, insertPatientVitalSchema, insertPatientInsuranceSchema, insertProgramEnrollmentSchema, insertTimeLogSchema } from "@shared/schema";
import { ProceduresTab, ImmunizationsTab, LabResultsTab, ScreeningsTab, ReferralsTab, RpmTab } from "./chart-tabs";

function getRiskBadge(level: string | null) {
  if (level === "high") return <Badge variant="destructive">High Risk</Badge>;
  if (level === "medium") return <Badge className="bg-yellow-500 text-white">Medium Risk</Badge>;
  if (level === "low") return <Badge className="bg-green-500 text-white">Low Risk</Badge>;
  return <Badge variant="secondary">{level || "N/A"}</Badge>;
}

function calculateAge(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age;
}

function PatientAvatar({ firstName, lastName, status }: { firstName: string | null; lastName: string | null; status: string }) {
  const initials = ((firstName?.[0] ?? "") + (lastName?.[0] ?? "")).toUpperCase() || "?";
  const colorClass =
    status === "active" ? "bg-emerald-500" :
    status === "prn" ? "bg-teal-500" :
    status === "inactive" ? "bg-amber-400" :
    status === "eligible" ? "bg-blue-500" :
    status === "considering" ? "bg-violet-400" :
    status === "declined" ? "bg-red-400" :
    status === "revoked" ? "bg-orange-400" :
    status === "failed_contact" ? "bg-slate-400" :
    status === "unenrolled" ? "bg-gray-400" :
    "bg-purple-400";
  return (
    <div className={`w-14 h-14 rounded-full flex items-center justify-center shrink-0 text-white text-xl font-bold shadow-sm ${colorClass}`}>
      {initials}
    </div>
  );
}

function InfoRow({ label, value, onClick }: { label: string; value: string | null | undefined; onClick?: () => void }) {
  return (
    <div>
      <p className="text-xs text-slate-500 mb-0.5">{label}</p>
      {onClick && value ? (
        <button
          onClick={onClick}
          className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer group transition-colors"
        >
          <Phone className="w-3 h-3 opacity-60 group-hover:opacity-100" />
          {value}
        </button>
      ) : (
        <p className="text-sm font-medium text-slate-900">{value || "—"}</p>
      )}
    </div>
  );
}

function OverviewTab({ patient, id, onCallPhone, canEdit }: { patient: Patient; id: string; onCallPhone?: () => void; canEdit: boolean }) {
  const { toast } = useToast();
  const { data: conditions } = useQuery<PatientCondition[]>({
    queryKey: ['/api/clinical/patients', id, 'conditions'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`); return res.json(); },
  });
  const { data: medications } = useQuery<PatientMedication[]>({
    queryKey: ['/api/clinical/patients', id, 'medications'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`); return res.json(); },
  });
  const { data: enrollments } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
  });

  const activeEnrollments = enrollments?.filter(e => e.status === "enrolled") ?? [];
  const activeMeds = medications?.filter(m => m.status === "active") ?? [];
  const primaryConditions = conditions?.filter(c => c.isPrimary) ?? [];

  // ── Inline edit state ──────────────────────────────────────────────────
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState({
    phone: patient.phone ?? "",
    email: patient.email ?? "",
    emergencyContactName: patient.emergencyContactName ?? "",
    emergencyContactPhone: patient.emergencyContactPhone ?? "",
    address: patient.address ?? "",
    city: patient.city ?? "",
    state: patient.state ?? "",
    zipCode: patient.zipCode ?? "",
    dateOfBirth: patient.dateOfBirth ?? "",
    gender: patient.gender ?? "",
  });

  const startEdit = () => {
    setDraft({
      phone: patient.phone ?? "",
      email: patient.email ?? "",
      emergencyContactName: patient.emergencyContactName ?? "",
      emergencyContactPhone: patient.emergencyContactPhone ?? "",
      address: patient.address ?? "",
      city: patient.city ?? "",
      state: patient.state ?? "",
      zipCode: patient.zipCode ?? "",
      dateOfBirth: patient.dateOfBirth ?? "",
      gender: patient.gender ?? "",
    });
    setIsEditing(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}`, {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to save");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id] });
      setIsEditing(false);
      toast({ title: "Patient profile updated" });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const field = (key: keyof typeof draft, label: string, placeholder?: string) => (
    <div>
      <p className="text-xs text-slate-500 mb-1">{label}</p>
      <Input
        value={draft[key]}
        onChange={e => setDraft(prev => ({ ...prev, [key]: e.target.value }))}
        placeholder={placeholder ?? label}
        className="h-8 text-sm"
      />
    </div>
  );

  return (
    <div className="space-y-5">
      {/* At-a-Glance summary strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center shrink-0">
            <Heart className="w-4.5 h-4.5 text-red-500" />
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900 leading-none">{conditions?.length ?? 0}</p>
            <p className="text-xs text-slate-500 mt-0.5">Conditions</p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
            <Pill className="w-4.5 h-4.5 text-blue-500" />
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900 leading-none">{activeMeds.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Active Medications</p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
            <ClipboardList className="w-4.5 h-4.5 text-emerald-600" />
          </div>
          <div>
            <p className="text-xl font-bold text-slate-900 leading-none">{activeEnrollments.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Active Programs</p>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-violet-100 flex items-center justify-center shrink-0">
            <Shield className="w-4.5 h-4.5 text-violet-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 leading-none capitalize">{patient.consentStatus || "—"}</p>
            <p className="text-xs text-slate-500 mt-0.5">Consent Status</p>
          </div>
        </div>
      </div>

      {/* Active programs pills */}
      {activeEnrollments.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-slate-500 font-medium">Active programs:</span>
          {activeEnrollments.map(e => (
            <Badge key={e.id} variant="secondary" className="font-medium text-xs">{e.programType}</Badge>
          ))}
        </div>
      )}

      {/* Primary conditions */}
      {primaryConditions.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Primary Conditions</p>
          <div className="flex flex-wrap gap-2">
            {primaryConditions.map(c => (
              <span key={c.id} className="inline-flex items-center gap-1.5 text-sm bg-red-50 text-red-800 border border-red-200 rounded-md px-2.5 py-1">
                <Heart className="w-3 h-3 text-red-400" />{c.icdCode} — {c.description}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Demographics card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold text-slate-700 uppercase tracking-wide">Demographics</CardTitle>
            {canEdit && !isEditing && (
              <Button size="sm" variant="outline" onClick={startEdit} className="h-7 gap-1.5 text-xs">
                <Pencil className="w-3 h-3" /> Edit
              </Button>
            )}
            {isEditing && (
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setIsEditing(false)} className="h-7 gap-1.5 text-xs" disabled={saveMutation.isPending}>
                  <X className="w-3 h-3" /> Cancel
                </Button>
                <Button size="sm" onClick={() => saveMutation.mutate()} className="h-7 gap-1.5 text-xs bg-teal-600 hover:bg-teal-700" disabled={saveMutation.isPending}>
                  <Save className="w-3 h-3" /> {saveMutation.isPending ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Contact Info */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Contact Information</p>
            {isEditing ? (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
                {field("phone", "Phone")}
                {field("email", "Email")}
                {field("emergencyContactName", "Emergency Contact")}
                {field("emergencyContactPhone", "Emergency Phone")}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
                <InfoRow label="Phone" value={patient.phone} onClick={onCallPhone} />
                <InfoRow label="Email" value={patient.email} />
                <InfoRow label="Emergency Contact" value={patient.emergencyContactName} />
                <InfoRow label="Emergency Phone" value={patient.emergencyContactPhone} />
              </div>
            )}
          </div>
          <div className="border-t border-slate-100" />
          {/* Address */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Address</p>
            {isEditing ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                {field("address", "Street Address")}
                {field("city", "City")}
                {field("state", "State", "e.g. MS")}
                {field("zipCode", "Zip Code")}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                <InfoRow label="Street Address" value={patient.address} />
                <InfoRow label="City" value={patient.city} />
                <InfoRow label="State" value={patient.state} />
                <InfoRow label="Zip Code" value={patient.zipCode} />
              </div>
            )}
          </div>
          <div className="border-t border-slate-100" />
          {/* Clinical */}
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Clinical & Administrative</p>
            {isEditing ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                {field("dateOfBirth", "Date of Birth", "YYYY-MM-DD")}
                <div>
                  <p className="text-xs text-slate-500 mb-1">Gender</p>
                  <Select value={draft.gender} onValueChange={v => setDraft(prev => ({ ...prev, gender: v }))}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Select gender" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="female">Female</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                      <SelectItem value="unknown">Unknown</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <InfoRow label="MRN" value={patient.mrn} />
                <InfoRow label="Provider" value={patient.primaryProviderName} />
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
                <InfoRow label="Date of Birth" value={patient.dateOfBirth} />
                <InfoRow label="Gender" value={patient.gender} />
                <InfoRow label="MRN" value={patient.mrn} />
                <InfoRow label="Provider" value={patient.primaryProviderName} />
                <InfoRow label="Risk Level" value={patient.riskLevel} />
                <InfoRow label="Risk Score" value={patient.riskScore != null ? `${patient.riskScore}/10` : null} />
                <InfoRow label="Engagement Score" value={patient.engagementScore != null ? `${patient.engagementScore}/10` : null} />
                <InfoRow label="Consent Status" value={patient.consentStatus} />
              </div>
            )}
          </div>
          {patient.notes && !isEditing && (
            <>
              <div className="border-t border-slate-100" />
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wider font-semibold mb-2">Notes</p>
                <p className="text-sm text-slate-700">{patient.notes}</p>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

interface Icd10Result { code: string; description: string; chronic: number; }

function Icd10SearchField({ onSelect, resetKey }: { onSelect: (code: string, desc: string) => void; resetKey?: number }) {
  const [query, setQuery] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { setQuery(""); setDebouncedQ(""); setOpen(false); }, [resetKey]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query), 300);
    return () => clearTimeout(t);
  }, [query]);

  const { data: results = [] } = useQuery<Icd10Result[]>({
    queryKey: ["/api/clinical/icd10/search", debouncedQ],
    queryFn: () => adminFetch(`/api/clinical/icd10/search?q=${encodeURIComponent(debouncedQ)}`).then(r => r.json()),
    enabled: debouncedQ.length >= 2,
  });

  useEffect(() => {
    setOpen(debouncedQ.length >= 2 && results.length > 0);
  }, [results, debouncedQ]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400 pointer-events-none" />
        <Input
          placeholder="Search ICD-10 code or condition name…"
          value={query}
          onChange={e => { setQuery(e.target.value); if (!e.target.value) setOpen(false); }}
          className="pl-8 text-sm"
          autoComplete="off"
        />
      </div>
      {open && (
        <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-lg shadow-xl max-h-64 overflow-y-auto">
          {results.map(r => (
            <button
              key={r.code}
              type="button"
              className="w-full text-left px-3 py-2.5 hover:bg-blue-50 flex items-center gap-2 border-b border-slate-50 last:border-0 transition-colors"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { onSelect(r.code, r.description); setQuery(r.code + " — " + r.description); setOpen(false); }}
            >
              <span className="font-mono text-sm font-bold text-blue-700 shrink-0 w-16">{r.code}</span>
              <span className="text-sm text-slate-700 flex-1 leading-tight">{r.description}</span>
              {r.chronic === 1 && (
                <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded font-medium shrink-0 border border-amber-200">Chronic</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ConditionsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientCondition | null>(null);
  const [searchResetKey, setSearchResetKey] = useState(0);
  const { data: conditions, isLoading } = useQuery<PatientCondition[]>({
    queryKey: ['/api/clinical/patients', id, 'conditions'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`); return res.json(); },
  });
  const form = useForm({ resolver: zodResolver(insertPatientConditionSchema.omit({ patientId: true })), defaultValues: { icdCode: "", description: "", status: "active", onsetDate: "", isPrimary: 0 } });
  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] }); toast({ title: "Condition added" }); setOpen(false); form.reset(); setSearchResetKey(k => k + 1); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/conditions/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] }); toast({ title: "Condition updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (cid: number) => { const res = await adminFetch(`/api/clinical/conditions/${cid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] }); toast({ title: "Condition removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(c: PatientCondition) {
    setEditItem(c);
    form.reset({ icdCode: c.icdCode, description: c.description, status: c.status, onsetDate: c.onsetDate || "", isPrimary: c.isPrimary ?? 0 });
  }

  if (isLoading) return <p>Loading...</p>;

  const conditionForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        {!editItem && (
          <div>
            <p className="text-xs font-medium text-slate-600 mb-1">Search ICD-10 Library</p>
            <Icd10SearchField
              resetKey={searchResetKey}
              onSelect={(code, desc) => {
                form.setValue("icdCode", code);
                form.setValue("description", desc);
              }}
            />
            <p className="text-xs text-slate-400 mt-1">Select a result to auto-fill the fields below, or type manually.</p>
          </div>
        )}
        <FormField control={form.control} name="icdCode" render={({ field }) => (<FormItem><FormLabel>ICD Code</FormLabel><FormControl><Input {...field} className="font-mono" /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Description</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="resolved">Resolved</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="onsetDate" render={({ field }) => (<FormItem><FormLabel>Onset Date</FormLabel><FormControl><Input type="date" {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="isPrimary" render={({ field }) => (<FormItem><FormLabel>Primary Condition</FormLabel><Select onValueChange={(v) => field.onChange(parseInt(v))} value={String(field.value)}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="1">Yes</SelectItem><SelectItem value="0">No</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Condition")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Conditions</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Condition</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Condition</DialogTitle></DialogHeader>{conditionForm}</DialogContent>
        </Dialog>
      </div>
      {!conditions?.length ? <p className="text-slate-500 text-sm py-8 text-center">No conditions recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>ICD Code</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead><TableHead>Onset</TableHead><TableHead>Primary</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {conditions.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-mono">{c.icdCode}</TableCell>
                <TableCell>{c.description}</TableCell>
                <TableCell><Badge variant={c.status === 'active' ? 'default' : 'secondary'}>{c.status}</Badge></TableCell>
                <TableCell>{c.onsetDate || "—"}</TableCell>
                <TableCell>{c.isPrimary ? "Yes" : "No"}</TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(c)} aria-label="Edit"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this item?")) delMut.mutate(c.id); }} aria-label="Delete"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Condition</DialogTitle></DialogHeader>{conditionForm}</DialogContent>
      </Dialog>
    </div>
  );
}

function MedicationsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientMedication | null>(null);
  const { data: meds, isLoading } = useQuery<PatientMedication[]>({
    queryKey: ['/api/clinical/patients', id, 'medications'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`); return res.json(); },
  });
  const form = useForm({ defaultValues: { name: "", dosage: "", frequency: "", prescribedBy: "", status: "active" } });
  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] }); toast({ title: "Medication added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/medications/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] }); toast({ title: "Medication updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (mid: number) => { const res = await adminFetch(`/api/clinical/medications/${mid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] }); toast({ title: "Medication removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(m: PatientMedication) {
    setEditItem(m);
    form.reset({ name: m.name, dosage: m.dosage || "", frequency: m.frequency || "", prescribedBy: m.prescribedBy || "", status: m.status || "active" });
  }

  if (isLoading) return <p>Loading...</p>;

  // Medication interaction checking - common known pairs
  const INTERACTIONS: [string, string, string][] = [
    ["warfarin", "aspirin", "Increased bleeding risk"],
    ["warfarin", "ibuprofen", "Increased bleeding risk"],
    ["warfarin", "nsaid", "Increased bleeding risk"],
    ["metformin", "contrast", "Risk of lactic acidosis"],
    ["lisinopril", "potassium", "Hyperkalemia risk"],
    ["lisinopril", "spironolactone", "Hyperkalemia risk"],
    ["simvastatin", "amiodarone", "Increased myopathy risk"],
    ["simvastatin", "amlodipine", "Increased myopathy risk"],
    ["methotrexate", "nsaid", "Methotrexate toxicity risk"],
    ["methotrexate", "ibuprofen", "Methotrexate toxicity risk"],
    ["digoxin", "amiodarone", "Digoxin toxicity risk"],
    ["clopidogrel", "omeprazole", "Reduced clopidogrel efficacy"],
    ["ssri", "tramadol", "Serotonin syndrome risk"],
    ["fluoxetine", "tramadol", "Serotonin syndrome risk"],
    ["sertraline", "tramadol", "Serotonin syndrome risk"],
    ["lithium", "lisinopril", "Lithium toxicity risk"],
    ["lithium", "ibuprofen", "Lithium toxicity risk"],
  ];

  const activeMeds = (meds || []).filter(m => m.status === "active").map(m => m.name.toLowerCase());
  const interactions: string[] = [];
  for (const [drug1, drug2, warning] of INTERACTIONS) {
    const has1 = activeMeds.some(n => n.includes(drug1));
    const has2 = activeMeds.some(n => n.includes(drug2));
    if (has1 && has2) interactions.push(`${drug1} + ${drug2}: ${warning}`);
  }

  const medForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="dosage" render={({ field }) => (<FormItem><FormLabel>Dosage</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="frequency" render={({ field }) => (<FormItem><FormLabel>Frequency</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="prescribedBy" render={({ field }) => (<FormItem><FormLabel>Prescribed By</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="discontinued">Discontinued</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Medication")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      {interactions.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3" role="alert">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            <span className="font-semibold text-sm text-red-700">Drug Interaction Warning</span>
          </div>
          <ul className="text-xs text-red-600 space-y-1 ml-6 list-disc">
            {interactions.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
          <p className="text-[10px] text-red-400 mt-2">Based on common known interactions. Always verify with clinical pharmacist.</p>
        </div>
      )}
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Medications</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Medication</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Medication</DialogTitle></DialogHeader>{medForm}</DialogContent>
        </Dialog>
      </div>
      {!meds?.length ? <p className="text-slate-500 text-sm py-8 text-center">No medications recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Dosage</TableHead><TableHead>Frequency</TableHead><TableHead>Prescribed By</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {meds.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">{m.name}</TableCell>
                <TableCell>{m.dosage || "—"}</TableCell>
                <TableCell>{m.frequency || "—"}</TableCell>
                <TableCell>{m.prescribedBy || "—"}</TableCell>
                <TableCell><Badge variant={m.status === 'active' ? 'default' : 'secondary'}>{m.status}</Badge></TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(m)} aria-label="Edit medication"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this medication?")) delMut.mutate(m.id); }} aria-label="Delete medication"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Medication</DialogTitle></DialogHeader>{medForm}</DialogContent>
      </Dialog>
    </div>
  );
}

function AllergiesTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientAllergy | null>(null);
  const { data: allergies, isLoading } = useQuery<PatientAllergy[]>({
    queryKey: ['/api/clinical/patients', id, 'allergies'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/allergies`); return res.json(); },
  });
  const form = useForm({ defaultValues: { allergen: "", reaction: "", severity: "moderate", status: "active" } });
  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/patients/${id}/allergies`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'allergies'] }); toast({ title: "Allergy added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/allergies/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'allergies'] }); toast({ title: "Allergy updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (aid: number) => { const res = await adminFetch(`/api/clinical/allergies/${aid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'allergies'] }); toast({ title: "Allergy removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(a: PatientAllergy) {
    setEditItem(a);
    form.reset({ allergen: a.allergen, reaction: a.reaction || "", severity: a.severity || "moderate", status: a.status || "active" });
  }

  if (isLoading) return <p>Loading...</p>;

  const allergyForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="allergen" render={({ field }) => (<FormItem><FormLabel>Allergen</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="reaction" render={({ field }) => (<FormItem><FormLabel>Reaction</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="severity" render={({ field }) => (<FormItem><FormLabel>Severity</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="mild">Mild</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="severe">Severe</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Allergy")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Allergies</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Allergy</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Allergy</DialogTitle></DialogHeader>{allergyForm}</DialogContent>
        </Dialog>
      </div>
      {!allergies?.length ? <p className="text-slate-500 text-sm py-8 text-center">No allergies recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Allergen</TableHead><TableHead>Reaction</TableHead><TableHead>Severity</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {allergies.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{a.allergen}</TableCell>
                <TableCell>{a.reaction || "—"}</TableCell>
                <TableCell><Badge variant={a.severity === 'severe' ? 'destructive' : 'secondary'}>{a.severity}</Badge></TableCell>
                <TableCell><Badge variant={a.status === 'active' ? 'default' : 'secondary'}>{a.status}</Badge></TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(a)} aria-label="Edit allergy"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this allergy?")) delMut.mutate(a.id); }} aria-label="Delete allergy"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Allergy</DialogTitle></DialogHeader>{allergyForm}</DialogContent>
      </Dialog>
    </div>
  );
}

const VITAL_RANGES: Record<string, { normal: string; warn: (v: string) => boolean }> = {
  blood_pressure: { normal: "< 120/80 mmHg", warn: (v) => { const m = v.match(/(\d+)\s*\/\s*(\d+)/); return m ? (parseInt(m[1]) >= 140 || parseInt(m[2]) >= 90) : false; } },
  "Blood Pressure": { normal: "< 120/80 mmHg", warn: (v) => { const m = v.match(/(\d+)\s*\/?\s*(\d*)/); return m ? (parseInt(m[1]) >= 140 || (m[2] ? parseInt(m[2]) >= 90 : false)) : false; } },
  heart_rate: { normal: "60-100 bpm", warn: (v) => { const n = parseFloat(v); return n < 50 || n > 110; } },
  "Heart Rate": { normal: "60-100 bpm", warn: (v) => { const n = parseFloat(v); return n < 50 || n > 110; } },
  temperature: { normal: "97.8-99.1 °F", warn: (v) => { const n = parseFloat(v); return n > 100.4 || n < 96; } },
  weight: { normal: "—", warn: () => false },
  "Weight": { normal: "—", warn: () => false },
  blood_glucose: { normal: "70-140 mg/dL", warn: (v) => { const n = parseFloat(v); return n < 60 || n > 180; } },
  "Blood Glucose": { normal: "70-140 mg/dL", warn: (v) => { const n = parseFloat(v); return n < 60 || n > 180; } },
  oxygen_saturation: { normal: ">= 95%", warn: (v) => { const n = parseFloat(v); return n < 92; } },
  "Oxygen Saturation": { normal: ">= 95%", warn: (v) => { const n = parseFloat(v); return n < 92; } },
  respiratory_rate: { normal: "12-20 breaths/min", warn: (v) => { const n = parseFloat(v); return n < 10 || n > 24; } },
  "Respiratory Rate": { normal: "12-20 breaths/min", warn: (v) => { const n = parseFloat(v); return n < 10 || n > 24; } },
};

function VitalsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data: vitals, isLoading } = useQuery<PatientVital[]>({
    queryKey: ['/api/clinical/patients', id, 'vitals'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/vitals?limit=50`); return res.json(); },
  });
  const form = useForm({ defaultValues: { vitalType: "blood_pressure", value: "", unit: "" } });
  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/patients/${id}/vitals`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'vitals'] }); toast({ title: "Vital recorded" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Vitals</h3>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Vital</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Record Vital</DialogTitle></DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => addMut.mutate(v))} className="space-y-3">
                <FormField control={form.control} name="vitalType" render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="blood_pressure">Blood Pressure</SelectItem><SelectItem value="heart_rate">Heart Rate</SelectItem><SelectItem value="temperature">Temperature</SelectItem><SelectItem value="weight">Weight</SelectItem><SelectItem value="blood_glucose">Blood Glucose</SelectItem><SelectItem value="oxygen_saturation">Oxygen Saturation</SelectItem><SelectItem value="respiratory_rate">Respiratory Rate</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="value" render={({ field }) => (<FormItem><FormLabel>Value</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="unit" render={({ field }) => (<FormItem><FormLabel>Unit</FormLabel><FormControl><Input {...field} placeholder="e.g. mmHg, bpm, °F" /></FormControl><FormMessage /></FormItem>)} />
                <Button type="submit" disabled={addMut.isPending} className="w-full">{addMut.isPending ? "Recording..." : "Record Vital"}</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
      {!vitals?.length ? <p className="text-slate-500 text-sm py-8 text-center">No vitals recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Value</TableHead><TableHead>Normal Range</TableHead><TableHead>Unit</TableHead><TableHead>Recorded At</TableHead></TableRow></TableHeader>
          <TableBody>
            {vitals.map((v) => {
              const range = VITAL_RANGES[v.vitalType];
              const isAbnormal = range?.warn(v.value);
              return (
                <TableRow key={v.id} className={isAbnormal ? "bg-red-50" : ""}>
                  <TableCell className="capitalize">{v.vitalType.replace(/_/g, ' ')}</TableCell>
                  <TableCell className={`font-medium ${isAbnormal ? "text-red-700 font-bold" : ""}`}>
                    {v.value}
                    {isAbnormal && <AlertTriangle className="w-3.5 h-3.5 inline ml-1 text-red-500" />}
                  </TableCell>
                  <TableCell className="text-xs text-slate-500">{range?.normal || "—"}</TableCell>
                  <TableCell>{v.unit || "—"}</TableCell>
                  <TableCell>{v.recordedAt ? new Date(v.recordedAt).toLocaleString() : "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function InsuranceTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientInsurance | null>(null);
  const { data: insurance, isLoading } = useQuery<PatientInsurance[]>({
    queryKey: ['/api/clinical/patients', id, 'insurance'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/insurance`); return res.json(); },
  });
  const form = useForm({ defaultValues: { payerName: "", memberId: "", groupNumber: "", planName: "", insuranceType: "primary", status: "active" } });
  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/patients/${id}/insurance`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'insurance'] }); toast({ title: "Insurance added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/insurance/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'insurance'] }); toast({ title: "Insurance updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (iid: number) => { const res = await adminFetch(`/api/clinical/insurance/${iid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'insurance'] }); toast({ title: "Insurance removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(i: PatientInsurance) {
    setEditItem(i);
    form.reset({ payerName: i.payerName || "", memberId: i.memberId || "", groupNumber: i.groupNumber || "", planName: i.planName || "", insuranceType: i.insuranceType || "primary", status: i.status || "active" });
  }

  if (isLoading) return <p>Loading...</p>;

  const insForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="payerName" render={({ field }) => (<FormItem><FormLabel>Payer Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="memberId" render={({ field }) => (<FormItem><FormLabel>Member ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="groupNumber" render={({ field }) => (<FormItem><FormLabel>Group Number</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="planName" render={({ field }) => (<FormItem><FormLabel>Plan Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="insuranceType" render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="secondary">Secondary</SelectItem><SelectItem value="tertiary">Tertiary</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Insurance")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Insurance</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Insurance</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Insurance</DialogTitle></DialogHeader>{insForm}</DialogContent>
        </Dialog>
      </div>
      {!insurance?.length ? <p className="text-slate-500 text-sm py-8 text-center">No insurance records yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Payer</TableHead><TableHead>Member ID</TableHead><TableHead>Group #</TableHead><TableHead>Plan</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {insurance.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="font-medium">{i.payerName}</TableCell>
                <TableCell>{i.memberId || "—"}</TableCell>
                <TableCell>{i.groupNumber || "—"}</TableCell>
                <TableCell>{i.planName || "—"}</TableCell>
                <TableCell className="capitalize">{i.insuranceType}</TableCell>
                <TableCell><Badge variant={i.status === 'active' ? 'default' : 'secondary'}>{i.status}</Badge></TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(i)} aria-label="Edit insurance"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this insurance record?")) delMut.mutate(i.id); }} aria-label="Delete insurance"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Insurance</DialogTitle></DialogHeader>{insForm}</DialogContent>
      </Dialog>
    </div>
  );
}

function ConsentBadge({ obtained, date }: { obtained: number | null; date: string | null }) {
  if (obtained) {
    return (
      <Badge className="bg-green-100 text-green-800 border-green-200 gap-1 text-[11px]">
        <ClipboardCheck className="w-3 h-3" /> Obtained{date ? ` · ${new Date(date).toLocaleDateString()}` : ""}
      </Badge>
    );
  }
  return <Badge variant="outline" className="text-amber-700 border-amber-300 text-[11px]">Pending</Badge>;
}

/* ProceduresTab, ImmunizationsTab, LabResultsTab, ScreeningsTab, ReferralsTab, RpmTab → imported from chart-tabs/ */


function EnrollmentsTab({ id, patient }: { id: string; patient: Patient }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [consentEnrollment, setConsentEnrollment] = useState<ProgramEnrollment | null>(null);
  const [consentDate, setConsentDate] = useState("");
  const [consentObtained, setConsentObtained] = useState(false);

  const { data: enrollments, isLoading } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
  });

  const form = useForm({ defaultValues: { programType: "CCM" } });

  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => {
      const res = await adminFetch(`/api/clinical/enrollments`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), practiceId: patient.practiceId, programType: vals.programType }) });
      if (!res.ok) throw new Error(await res.text());
      const enrollment = await res.json();
      // Auto-create a care plan for the new enrollment
      try {
        await adminFetch(`/api/clinical/care-plans`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), enrollmentId: enrollment.id, title: `${vals.programType} Care Plan`, status: "active" }) });
      } catch { /* care plan creation is best-effort */ }
      return enrollment;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'enrollments'] }); queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] }); queryClient.invalidateQueries({ queryKey: ['/api/clinical/dashboard/stats'] }); queryClient.invalidateQueries({ queryKey: ['/api/clinical/worklists'] }); queryClient.invalidateQueries({ queryKey: ['/api/clinical/analytics/panel'] }); toast({ title: "Enrolled with care plan created" }); setAddOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  const consentMut = useMutation({
    mutationFn: async () => {
      if (!consentEnrollment) return;
      const res = await adminFetch(`/api/clinical/enrollments/${consentEnrollment.id}`, {
        method: 'PUT',
        body: JSON.stringify({ consentObtained: consentObtained ? 1 : 0, consentDate: consentDate || null }),
      });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'enrollments'] });
      toast({ title: "Consent recorded" });
      setConsentEnrollment(null);
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function openConsent(e: ProgramEnrollment) {
    setConsentEnrollment(e);
    setConsentObtained(true);
    setConsentDate(e.consentDate || new Date().toISOString().slice(0, 10));
  }

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Program Enrollments</h3>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Enrollment</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Enroll in Program</DialogTitle></DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => addMut.mutate(v))} className="space-y-3">
                <FormField control={form.control} name="programType" render={({ field }) => (
                  <FormItem><FormLabel>Program</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>{["CCM","PCM","BHI","RPM","RTM","TCM","APCM","AWV"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select><FormMessage />
                  </FormItem>
                )} />
                <Button type="submit" disabled={addMut.isPending} className="w-full">{addMut.isPending ? "Enrolling..." : "Enroll"}</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {!enrollments?.length ? <p className="text-slate-500 text-sm py-8 text-center">No program enrollments yet.</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Program</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Enrolled At</TableHead>
              <TableHead>Consent</TableHead>
              <TableHead>Care Manager</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {enrollments.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="font-medium">{e.programType}</TableCell>
                <TableCell><Badge variant={e.status === 'enrolled' ? 'default' : 'secondary'}>{e.status}</Badge></TableCell>
                <TableCell className="text-sm text-slate-500">{e.enrolledAt ? new Date(e.enrolledAt).toLocaleDateString() : "—"}</TableCell>
                <TableCell><ConsentBadge obtained={e.consentObtained} date={e.consentDate} /></TableCell>
                <TableCell className="text-sm text-slate-500">{e.assignedCareManagerId || "—"}</TableCell>
                <TableCell>
                  <Button size="sm" variant="outline" onClick={() => openConsent(e)} className="h-7 text-xs gap-1">
                    <ClipboardCheck className="w-3 h-3" /> Record Consent
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Consent Dialog */}
      <Dialog open={!!consentEnrollment} onOpenChange={(o) => { if (!o) setConsentEnrollment(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Consent — {consentEnrollment?.programType}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConsentObtained(!consentObtained)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                  consentObtained
                    ? "bg-green-50 border-green-400 text-green-800"
                    : "bg-slate-50 border-slate-200 text-slate-600"
                }`}
              >
                <ClipboardCheck className={`w-4 h-4 ${consentObtained ? "text-green-600" : "text-slate-400"}`} />
                {consentObtained ? "Consent Obtained" : "Consent Not Yet Obtained"}
              </button>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Consent Date</label>
              <Input type="date" value={consentDate} onChange={e => setConsentDate(e.target.value)} />
            </div>
            <div className="flex gap-3 pt-1">
              <Button onClick={() => consentMut.mutate()} disabled={consentMut.isPending} className="gap-1">
                <Save className="w-4 h-4" />{consentMut.isPending ? "Saving..." : "Save"}
              </Button>
              <Button variant="outline" onClick={() => setConsentEnrollment(null)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <TcClaimsSection id={id} />
    </div>
  );
}

const CPT_LABELS: Record<string, string> = {
  "99490": "CCM", "99439": "CCM Additional", "99487": "CCM Complex", "99489": "CCM Complex Additional",
  "99457": "RPM Monthly Monitoring", "99458": "RPM Additional", "99484": "BHI", "99491": "CCM (Physician)",
  "99453": "RPM Setup", "99454": "RPM Device Supply", "99426": "PCM", "99427": "PCM Additional",
};

function TcClaimsSection({ id }: { id: string }) {
  const { data: claims = [], isLoading } = useQuery<any[]>({
    queryKey: ['/api/clinical/patients', id, 'tc-claims'],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/tc-claims`).then(r => r.json()),
  });

  if (isLoading) return null;
  if (!claims.length) return null;

  const sortedClaims = [...claims].sort((a, b) => {
    const da = a.createdDate || a.billablePeriodStart || "";
    const db = b.createdDate || b.billablePeriodStart || "";
    return db.localeCompare(da);
  });

  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-3 border-b bg-slate-50/80">
        <CardTitle className="text-sm flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-blue-600" /> TC Claims
          <span className="text-xs text-slate-400 font-normal">({claims.length})</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b-2 border-blue-200 bg-blue-50/60">
                <th className="text-left py-2.5 px-3 text-xs font-semibold text-blue-900">Date of Service</th>
                <th className="text-left py-2.5 px-3 text-xs font-semibold text-blue-900 min-w-[220px]">CPT Code</th>
                <th className="text-left py-2.5 px-3 text-xs font-semibold text-blue-900 min-w-[140px]">Note</th>
                <th className="text-left py-2.5 px-3 text-xs font-semibold text-blue-900">Care Manager</th>
                <th className="text-left py-2.5 px-3 text-xs font-semibold text-blue-900">TC Claim</th>
              </tr>
            </thead>
            <tbody>
              {sortedClaims.map((claim: any) => {
                const procedures = typeof claim.procedures === "string" ? JSON.parse(claim.procedures) : (claim.procedures || []);
                const cptParts = procedures.map((p: any) => {
                  const label = CPT_LABELS[p.code] || p.display || p.code;
                  const mult = p.multiplier && p.multiplier > 1 ? `${p.multiplier} × ` : "";
                  return `${mult}${p.code} - ${label}`;
                });
                const infoText = claim.submittedInfo || "";
                const minutesMatch = infoText.match(/(\d+)\s*minutes/i);
                const minutes = minutesMatch ? parseInt(minutesMatch[1]) : null;
                const monthMatch = infoText.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i);
                const programMatch = infoText.match(/^(CCM|RPM|BHI|PCM)\s/i);
                const noteTitle = monthMatch ? `${programMatch?.[1]?.toUpperCase() || ""} ${monthMatch[1]} ${monthMatch[2]}` : infoText;
                const dateOfService = claim.createdDate ? new Date(claim.createdDate).toLocaleDateString() : "—";
                const billableDate = claim.billablePeriodStart ? new Date(claim.billablePeriodStart).toLocaleDateString() : dateOfService;
                return (
                  <tr key={claim.id} className="border-b border-slate-100 hover:bg-blue-50/30 align-top">
                    <td className="py-3 px-3 text-xs text-slate-600">{dateOfService}</td>
                    <td className="py-3 px-3 text-xs">
                      {cptParts.map((c: string, i: number) => <div key={i} className="font-semibold text-slate-800">{c}</div>)}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <div className="text-slate-700">{noteTitle}</div>
                      {minutes !== null && (
                        <div className={`font-bold mt-0.5 ${minutes >= 20 ? "text-green-600" : "text-blue-600"}`}>{minutes} min</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-blue-600">{claim.careManagerName || claim.careManagerRef?.replace("CareTeam/", "") || "—"}</td>
                    <td className="py-3 px-3 text-xs text-slate-500">
                      <div>TC ID: {claim.tcClaimId || "—"}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Billable: {billableDate}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

function CarePlansTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<CarePlan | null>(null);
  const { data: plans, isLoading } = useQuery<CarePlan[]>({
    queryKey: ['/api/clinical/patients', id, 'care-plans'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/care-plans`); return res.json(); },
  });
  const { data: enrollments } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
  });

  const [cpTitle, setCpTitle] = useState("");
  const [cpEnrollmentId, setCpEnrollmentId] = useState("");
  const [cpStatus, setCpStatus] = useState("active");

  const addMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/care-plans`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), enrollmentId: parseInt(cpEnrollmentId), title: cpTitle, status: "active" }) });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] }); toast({ title: "Care plan created" }); setAddOpen(false); setCpTitle(""); setCpEnrollmentId(""); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const editMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/care-plans/${editPlan!.id}`, { method: 'PUT', body: JSON.stringify({ title: cpTitle, status: cpStatus }) });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] }); toast({ title: "Care plan updated" }); setEditPlan(null); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function openEditPlan(p: CarePlan) {
    setEditPlan(p);
    setCpTitle(p.title);
    setCpStatus(p.status);
  }

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Care Plans</h3>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Create Care Plan</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Care Plan</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium block mb-1">Enrollment</label>
                <Select value={cpEnrollmentId} onValueChange={setCpEnrollmentId}>
                  <SelectTrigger><SelectValue placeholder="Select enrollment..." /></SelectTrigger>
                  <SelectContent>
                    {enrollments?.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.programType} — {e.status}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Title</label>
                <Input value={cpTitle} onChange={e => setCpTitle(e.target.value)} placeholder="e.g. CCM Care Plan - Diabetes Management" />
              </div>
              <Button onClick={() => addMut.mutate()} disabled={addMut.isPending || !cpTitle || !cpEnrollmentId} className="w-full">{addMut.isPending ? "Creating..." : "Create Care Plan"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      {!plans?.length ? (
        <div className="text-center py-8">
          <ClipboardList className="w-10 h-10 mx-auto text-slate-300 mb-2" />
          <p className="text-slate-500 text-sm">No care plans yet. Create one to start documenting goals, barriers, and interventions.</p>
        </div>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {plans.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.title}</TableCell>
                <TableCell><Badge variant={p.status === 'active' ? 'default' : 'secondary'}>{p.status}</Badge></TableCell>
                <TableCell>{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—"}</TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEditPlan(p)} aria-label="Edit care plan"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { adminFetch(`/api/clinical/care-plans/${p.id}/export`).then(r => r.text()).then(html => { const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); } }); }} aria-label="Export care plan"><Download className="w-4 h-4 text-green-600" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editPlan} onOpenChange={(o) => { if (!o) setEditPlan(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Care Plan</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium block mb-1">Title</label>
              <Input value={cpTitle} onChange={e => setCpTitle(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">Status</label>
              <Select value={cpStatus} onValueChange={setCpStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="revoked">Revoked</SelectItem></SelectContent>
              </Select>
            </div>
            <Button onClick={() => editMut.mutate()} disabled={editMut.isPending} className="w-full">{editMut.isPending ? "Saving..." : "Save Changes"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TimeLogsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data: logs, isLoading } = useQuery<TimeLog[]>({
    queryKey: ['/api/clinical/patients', id, 'time-logs'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/time-logs`); return res.json(); },
  });
  const form = useForm({ defaultValues: { programType: "CCM", durationSeconds: 0, activityType: "care_coordination", logDate: new Date().toISOString().split('T')[0], description: "" } });
  const addMut = useMutation({
    mutationFn: async (vals: Record<string, string | number>) => { const res = await adminFetch(`/api/clinical/time-logs`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), userId: 1, programType: vals.programType, durationSeconds: parseInt(vals.durationSeconds), activityType: vals.activityType, logDate: vals.logDate, description: vals.description }) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'time-logs'] }); toast({ title: "Time log added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Time Logs</h3>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Time Log</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Log Time</DialogTitle></DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => addMut.mutate(v))} className="space-y-3">
                <FormField control={form.control} name="programType" render={({ field }) => (<FormItem><FormLabel>Program</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent>{["CCM","PCM","BHI","RPM","RTM","TCM","APCM","AWV"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="durationSeconds" render={({ field }) => (<FormItem><FormLabel>Duration (seconds)</FormLabel><FormControl><Input type="number" {...field} onChange={e => field.onChange(e.target.value)} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="activityType" render={({ field }) => (<FormItem><FormLabel>Activity Type</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="care_coordination">Care Coordination</SelectItem><SelectItem value="phone_call">Phone Call</SelectItem><SelectItem value="documentation">Documentation</SelectItem><SelectItem value="review">Review</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="logDate" render={({ field }) => (<FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Description</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                <Button type="submit" disabled={addMut.isPending} className="w-full">{addMut.isPending ? "Logging..." : "Log Time"}</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
      {!logs?.length ? <p className="text-slate-500 text-sm py-8 text-center">No time logs recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Program</TableHead><TableHead>Duration</TableHead><TableHead>Activity</TableHead><TableHead>Description</TableHead><TableHead>Date</TableHead></TableRow></TableHeader>
          <TableBody>
            {logs.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="font-medium">{l.programType}</TableCell>
                <TableCell>{Math.round(l.durationSeconds / 60)} min</TableCell>
                <TableCell className="capitalize">{l.activityType.replace(/_/g, ' ')}</TableCell>
                <TableCell>{l.description || "—"}</TableCell>
                <TableCell>{l.logDate}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

// ─── Patient Notes Panel ──────────────────────────────────────────────────────

function PatientNotesPanel({ id }: { id: string }) {
  const { toast } = useToast();
  const patientId = parseInt(id);
  const [message, setMessage] = useState("");
  const feedRef = useRef<HTMLDivElement>(null);

  const { data: messages = [], isLoading } = useQuery<CareTeamMessage[]>({
    queryKey: ["/api/clinical/patients", patientId, "messages"],
    queryFn: () => adminFetch(`/api/clinical/patients/${patientId}/messages`).then(r => r.json()),
  });

  const postMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${patientId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: message.trim(), messageType: "note" }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setMessage("");
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
      setTimeout(() => { if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight; }, 100);
    },
    onError: (err: Error) => toast({ title: "Failed to post note", description: err.message, variant: "destructive" }),
  });

  function formatNoteTime(dateStr: string) {
    const d = new Date(dateStr);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const isYesterday = new Date(now.getTime() - 86400000).toDateString() === d.toDateString();
    if (isToday) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (isYesterday) return "Yesterday";
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function groupByDate(msgs: CareTeamMessage[]) {
    const groups: { label: string; items: CareTeamMessage[] }[] = [];
    let currentLabel = "";
    for (const msg of [...msgs].reverse()) {
      const d = new Date(msg.createdAt);
      const now = new Date();
      const isToday = d.toDateString() === now.toDateString();
      const isYesterday = new Date(now.getTime() - 86400000).toDateString() === d.toDateString();
      const label = isToday ? "Today" : isYesterday ? "Yesterday" : d.toLocaleDateString("en-US", { month: "long", day: "numeric" });
      if (label !== currentLabel) {
        groups.push({ label, items: [msg] });
        currentLabel = label;
      } else {
        groups[groups.length - 1].items.push(msg);
      }
    }
    return groups;
  }

  const noteTypeColors: Record<string, string> = {
    consult_note: "bg-violet-100 text-violet-700",
    care_team: "bg-blue-100 text-blue-700",
    support_social: "bg-green-100 text-green-700",
    handoff: "bg-teal-100 text-teal-700",
    alert: "bg-red-100 text-red-700",
    "follow-up": "bg-amber-100 text-amber-700",
    note: "bg-slate-100 text-slate-700",
  };

  const noteTypeIcons: Record<string, typeof MessageSquare> = {
    consult_note: UserCheck,
    care_team: MessageSquare,
    support_social: Heart,
    alert: AlertTriangle,
    "follow-up": Clock,
    handoff: Send,
    note: MessageSquare,
  };

  const grouped = groupByDate(messages);

  return (
    <div className="notes-panel">
      {/* Panel Header */}
      <div className="px-5 py-4 border-b border-white/30 shrink-0">
        <h3 className="section-heading flex items-center gap-2 text-base">
          <MessageSquare className="w-4.5 h-4.5 text-[#6063ee]" />Patient Notes
        </h3>
        <p className="text-xs text-[#414755] mt-0.5">Team communication feed</p>
      </div>

      {/* Scrollable Feed */}
      <div ref={feedRef} className="flex-1 overflow-y-auto p-5 space-y-6 scroll-smooth">
        {isLoading && <div className="text-center py-8 text-[#414755] text-sm">Loading notes…</div>}
        {!isLoading && messages.length === 0 && (
          <div className="text-center py-10 text-[#414755]/60 text-sm">
            <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
            No notes yet. Add the first note below.
          </div>
        )}
        {grouped.map(({ label, items }) => (
          <div key={label} className="space-y-4">
            {/* Date divider */}
            <div className="relative flex items-center justify-center">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#c1c6d7]/40" />
              </div>
              <span className="relative px-3 bg-white/60 text-[10px] font-black uppercase tracking-widest text-[#414755]/60 rounded-full">
                {label}
              </span>
            </div>
            {/* Note entries */}
            {items.map(msg => {
              const NoteIcon = noteTypeIcons[msg.messageType] ?? MessageSquare;
              const colorClass = noteTypeColors[msg.messageType] ?? noteTypeColors.note;
              return (
                <div key={msg.id} className="flex gap-3">
                  <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${colorClass}`}>
                    <NoteIcon className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#191c1e]">{msg.authorName}</p>
                      <span className="text-[10px] font-medium text-[#414755]/60 shrink-0">{formatNoteTime(msg.createdAt)}</span>
                    </div>
                    <div className="bg-[#f2f4f6]/80 p-2.5 rounded-xl rounded-tl-sm border border-white/50">
                      <p className="text-xs text-[#414755] leading-relaxed">{msg.message}</p>
                    </div>
                    {msg.isPinned && (
                      <div className="flex items-center gap-1 text-[10px] text-amber-600">
                        <Pin className="w-2.5 h-2.5 fill-amber-500" />Pinned
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Add Note Input */}
      <div className="p-4 border-t border-white/30 bg-white/20 shrink-0">
        <div className="flex items-center gap-2">
          <input
            className="flex-1 bg-white/70 border border-white/50 rounded-full px-4 py-2 text-sm text-[#191c1e] placeholder:text-[#414755]/50 focus:ring-2 focus:ring-[#6063ee]/20 focus:outline-none transition-all"
            placeholder="Add note…"
            value={message}
            onChange={e => setMessage(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && message.trim()) { e.preventDefault(); postMutation.mutate(); } }}
          />
          <button
            className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0058bc] to-[#0070eb] text-white flex items-center justify-center shadow-md shadow-blue-500/20 active:scale-90 transition-all disabled:opacity-50"
            onClick={() => message.trim() && postMutation.mutate()}
            disabled={!message.trim() || postMutation.isPending}
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PatientChart({ patientId: propPatientId, onBack: propOnBack, canEditOverride }: { patientId?: number; onBack?: () => void; canEditOverride?: boolean } = {}) {
  const [, params] = useRoute("/clinical/patients/:id");
  const id = propPatientId ? String(propPatientId) : (params?.id || "");
  const { toast } = useToast();

  const { data: patient, isLoading } = useQuery<Patient>({
    queryKey: ['/api/clinical/patients', id],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}`);
      return res.json();
    },
    enabled: !!id,
  });

  const { data: scoreHistory = [] } = useQuery<PatientScoreHistory[]>({
    queryKey: ['/api/clinical/patients', id, 'score-history'],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/score-history`);
      return res.json();
    },
    enabled: !!id,
  });

  const { data: conditionsList = [] } = useQuery<PatientCondition[]>({
    queryKey: ['/api/clinical/patients', id, 'conditions'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`); return res.json(); },
    enabled: !!id,
  });

  const { data: medicationsList = [] } = useQuery<PatientMedication[]>({
    queryKey: ['/api/clinical/patients', id, 'medications'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`); return res.json(); },
    enabled: !!id,
  });

  const { data: enrollmentsList = [] } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
    enabled: !!id,
  });

  const { data: vitalsList = [] } = useQuery<PatientVital[]>({
    queryKey: ['/api/clinical/patients', id, 'vitals'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/vitals`); return res.json(); },
    enabled: !!id,
  });

  const invalidatePopulationHealth = () => {
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === "string" && key.startsWith("/api/admin/population-health");
      },
    });
  };

  const computeRiskMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/compute-risk`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'score-history'] });
      invalidatePopulationHealth();
      toast({ title: `Risk score updated: ${data.riskScore}/10 (${data.riskLevel})` });
    },
    onError: (e: Error) => toast({ title: "Error computing risk", description: e.message, variant: "destructive" }),
  });

  const computeEngagementMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/compute-engagement`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'score-history'] });
      invalidatePopulationHealth();
      toast({ title: `Engagement score updated: ${data.engagementScore}/10` });
    },
    onError: (e: Error) => toast({ title: "Error computing engagement", description: e.message, variant: "destructive" }),
  });

  const tcSyncMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/admin/tc/sync-patient/${id}`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] });
      // Also refresh the admin patient roster so status changes are immediately reflected
      queryClient.invalidateQueries({ queryKey: ['/api/admin/practices'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients'] });
      toast({ title: "Sync complete", description: "Patient data refreshed from ThoroughCare." });
    },
    onError: (e: Error) => toast({ title: "Sync failed", description: e.message, variant: "destructive" }),
  });

  const { data: smartAlerts } = useQuery<{ alerts: Array<{ type: string; severity: string; message: string; tab?: string }> }>({
    queryKey: ["/api/clinical/patients", id, "smart-alerts"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/smart-alerts`).then(r => r.json()),
    enabled: !!id,
    staleTime: 60000,
  });
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(new Set());
  const visibleAlerts = (smartAlerts?.alerts ?? []).filter(a => !dismissedAlerts.has(a.message));

  const [bannerEditMode, setBannerEditMode] = useState(false);
  const [bannerDraft, setBannerDraft] = useState("");
  const [bannerCollapsed, setBannerCollapsed] = useState(false);
  const [showContactPanel, setShowContactPanel] = useState(false);
  const [prnConfirmOpen, setPrnConfirmOpen] = useState(false);
  const [commRiskDismissed, setCommRiskDismissed] = useState(false);

  const { data: prnEligibility } = useQuery<{
    eligible: boolean;
    requirements: Record<string, { met: boolean; label: string; required?: number; actual?: number | null }>;
    totalAttempts: number;
    daysSinceContact: number | null;
    lastSuccessfulContactDate: string | null;
  }>({
    queryKey: ["/api/clinical/patients", id, "prn-eligibility"],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/prn-eligibility`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!id && patient?.status === "active",
    staleTime: 30000,
  });

  const { data: commRisk } = useQuery<{
    isCommRisk: boolean;
    daysSinceContact: number | null;
    lastSuccessfulContactDate: string | null;
  }>({
    queryKey: ["/api/clinical/patients", id, "comm-risk"],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/comm-risk`);
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!id && patient?.status === "active",
    staleTime: 30000,
  });

  const prnSubmitMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/prn-submit`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "prn-eligibility"] });
      setPrnConfirmOpen(false);
      toast({ title: "Patient submitted to PRN queue", description: "April will review the communication history." });
    },
    onError: (e: Error) => toast({ title: "Error submitting PRN", description: e.message, variant: "destructive" }),
  });

  const commRiskDismissMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/comm-risk/dismiss`, {
        method: "POST",
        body: JSON.stringify({
          daysSinceContact: commRisk?.daysSinceContact,
          lastContactDate: commRisk?.lastSuccessfulContactDate,
        }),
      });
      if (!res.ok) throw new Error("Failed to log dismissal");
      return res.json();
    },
    onSuccess: () => setCommRiskDismissed(true),
  });

  const { data: coas = [] } = useQuery<PatientCoa[]>({
    queryKey: ["/api/clinical/patients", id, "coas"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/coas`).then(r => r.json()),
    enabled: !!id,
  });
  const hasPendingCoa = coas.some(c => c.outcomeStatus === "pending_action");

  const bannerMutation = useMutation({
    mutationFn: async (notes: string) => {
      const res = await adminFetch(`/api/clinical/patients/${id}/banner-notes`, {
        method: "PUT",
        body: JSON.stringify({ notes }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id] });
      setBannerEditMode(false);
      toast({ title: "Internal notes saved" });
    },
    onError: (e: Error) => toast({ title: "Failed to save notes", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="p-6"><p>Loading...</p></div>;
  if (!patient) return <div className="p-6"><p>Patient not found.</p></div>;

  const canEdit = canEditOverride !== undefined ? canEditOverride : (() => { const u = getAdminUser(); return u?.role === "super_admin" || u?.id === patient.assignedCareManagerId; })();

  return (
    <div className="patient-chart-page space-y-4">
      {/* ── Alert Banners ── */}
      {(visibleAlerts.length > 0 || hasPendingCoa) && (
        <div className="space-y-2">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.message}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl border text-sm ${
                alert.severity === "critical"
                  ? "bg-red-50/80 border-red-200/60 text-red-800"
                  : alert.severity === "info"
                  ? "bg-blue-50/80 border-blue-200/60 text-blue-800"
                  : "bg-amber-50/80 border-amber-200/60 text-amber-800"
              }`}
            >
              {alert.severity === "info"
                ? <CreditCard className="w-4 h-4 shrink-0 text-blue-500" />
                : <AlertTriangle className={`w-4 h-4 shrink-0 ${alert.severity === "critical" ? "text-red-500" : "text-amber-500"}`} />
              }
              <span className="flex-1 font-medium">{alert.message}</span>
              <button
                onClick={() => setDismissedAlerts(prev => new Set(prev).add(alert.message))}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {hasPendingCoa && (
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl border bg-red-50/80 border-red-200/60 text-red-800 text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" />
              <span className="flex-1 font-medium">This patient has a Clinical Outcome Analysis requiring action.</span>
            </div>
          )}
        </div>
      )}

      {/* ── Glass Patient Header Strip ── */}
      <div className="glass-card px-6 py-5">
        <div className="mb-3">
          {propOnBack ? (
            <Button variant="ghost" size="sm" className="-ml-2 text-[#414755] hover:text-[#191c1e] text-xs h-7" onClick={propOnBack}>
              <ArrowLeft className="w-3.5 h-3.5 mr-1" />Back to Patients
            </Button>
          ) : (
            <Link href="/clinical/patients">
              <Button variant="ghost" size="sm" className="-ml-2 text-[#414755] hover:text-[#191c1e] text-xs h-7">
                <ArrowLeft className="w-3.5 h-3.5 mr-1" />Back to Patients
              </Button>
            </Link>
          )}
        </div>
        <div className="flex items-start gap-5 flex-wrap">
          <PatientAvatar firstName={patient.firstName} lastName={patient.lastName} status={patient.status} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-extrabold text-[#191c1e] leading-tight tracking-tight" style={{ fontFamily: 'Manrope, Inter, sans-serif', letterSpacing: '-0.02em' }}>
                {patient.lastName}, {patient.firstName}
              </h1>
              {patient.ehrSource === "athenaone" && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100/80 text-purple-700">AthenaOne</span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-0.5 mt-1.5 text-sm text-[#414755]">
              {patient.dateOfBirth && (
                <span>DOB: {patient.dateOfBirth}{calculateAge(patient.dateOfBirth) !== null ? ` · Age ${calculateAge(patient.dateOfBirth)}` : ""}</span>
              )}
              {patient.gender && <span className="capitalize">{patient.gender}</span>}
              {patient.mrn && <span className="font-mono">MRN: {patient.mrn}</span>}
              {patient.primaryProviderName && <span>Provider: {patient.primaryProviderName}</span>}
              {patient.phone && (
                <button
                  onClick={() => setShowContactPanel(true)}
                  className="flex items-center gap-1 text-blue-600 hover:text-blue-800 hover:underline transition-colors group"
                  title="Click to call"
                >
                  <Phone className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                  {patient.phone}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 mt-2.5 flex-wrap">
              <Badge variant={patient.status === "active" ? "default" : "secondary"} className="capitalize rounded-full">{patient.status}</Badge>
              {getRiskBadge(patient.riskLevel)}
              {patient.riskScore != null && (
                <span className="inline-flex items-center text-xs bg-slate-100/80 text-slate-600 px-3 py-0.5 rounded-full font-medium">
                  Risk {patient.riskScore}/10
                </span>
              )}
              {patient.engagementScore != null && (
                <span className={`inline-flex items-center text-xs px-3 py-0.5 rounded-full font-medium ${
                  patient.engagementScore >= 7 ? "bg-emerald-100/80 text-emerald-700" :
                  patient.engagementScore >= 4 ? "bg-amber-100/80 text-amber-700" :
                  "bg-red-100/80 text-red-700"
                }`}>
                  Engagement {patient.engagementScore}/10
                </span>
              )}
              {patient.consentStatus && (
                <span className="inline-flex items-center text-xs bg-violet-100/80 text-violet-700 px-3 py-0.5 rounded-full font-medium capitalize">
                  Consent: {patient.consentStatus}
                </span>
              )}
            </div>
            {/* Summary stat pills */}
            <div className="flex items-center gap-3 mt-3 flex-wrap">
              <div className="flex items-center gap-1.5 bg-white/60 border border-white/50 rounded-full px-3 py-1 text-xs font-semibold text-[#191c1e]">
                <Heart className="w-3 h-3 text-[#6063ee]" />
                {conditionsList.length} Condition{conditionsList.length !== 1 ? "s" : ""}
              </div>
              <div className="flex items-center gap-1.5 bg-white/60 border border-white/50 rounded-full px-3 py-1 text-xs font-semibold text-[#191c1e]">
                <Pill className="w-3 h-3 text-emerald-600" />
                {medicationsList.length} Medication{medicationsList.length !== 1 ? "s" : ""}
              </div>
              <div className="flex items-center gap-1.5 bg-white/60 border border-white/50 rounded-full px-3 py-1 text-xs font-semibold text-[#191c1e]">
                <ClipboardList className="w-3 h-3 text-amber-600" />
                {enrollmentsList.filter(e => e.status === "enrolled").length} Active Program{enrollmentsList.filter(e => e.status === "enrolled").length !== 1 ? "s" : ""}
              </div>
            </div>
            {scoreHistory.length >= 2 && (
              <div className="mt-3">
                <p className="text-xs text-[#414755] mb-1 font-medium">Health Score Trend</p>
                <ResponsiveContainer width="100%" height={60}>
                  <LineChart data={scoreHistory.map(h => ({
                    label: new Date(h.computedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
                    risk: h.riskScore,
                    engagement: h.engagementScore,
                  }))} margin={{ top: 2, right: 4, left: -28, bottom: 0 }}>
                    <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                    <YAxis domain={[0, 10]} tick={{ fontSize: 9, fill: "#94a3b8" }} tickLine={false} axisLine={false} ticks={[0, 5, 10]} />
                    <Tooltip contentStyle={{ fontSize: 11, padding: "4px 8px", borderRadius: 6 }} formatter={(val: any, name: string) => [`${val}/10`, name === "risk" ? "Risk" : "Engagement"]} />
                    <Line type="monotone" dataKey="risk" stroke="#ef4444" strokeWidth={1.5} dot={false} connectNulls />
                    <Line type="monotone" dataKey="engagement" stroke="#10b981" strokeWidth={1.5} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2 items-start shrink-0">
            <Button
              size="sm"
              onClick={() => setShowContactPanel(true)}
              className="gap-1.5 text-xs h-8 bg-gradient-to-br from-[#0058bc] to-[#0070eb] hover:opacity-90 text-white rounded-full shadow-md shadow-blue-500/20"
            >
              <PhoneCall className="w-3.5 h-3.5" />Contact Patient
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => computeRiskMut.mutate()}
              disabled={computeRiskMut.isPending}
              className="gap-1.5 text-xs h-8 rounded-full bg-white/60 border-white/50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${computeRiskMut.isPending ? "animate-spin" : ""}`} />
              {computeRiskMut.isPending ? "Computing…" : "Compute Risk"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => tcSyncMut.mutate()}
              disabled={tcSyncMut.isPending}
              className="gap-1.5 text-xs h-8 rounded-full border-blue-200/60 text-blue-600 bg-blue-50/60 hover:bg-blue-100/60"
            >
              <CloudDownload className={`w-3.5 h-3.5 ${tcSyncMut.isPending ? "animate-bounce" : ""}`} />
              {tcSyncMut.isPending ? "Syncing…" : "Sync from TC"}
            </Button>
            {patient.status === "active" && (
              <div className="relative group">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => prnEligibility?.eligible && setPrnConfirmOpen(true)}
                  disabled={!prnEligibility?.eligible}
                  className={`gap-1.5 text-xs h-8 rounded-full ${prnEligibility?.eligible ? "border-red-200/60 text-red-600 bg-red-50/60 hover:bg-red-100/60" : "opacity-50 cursor-not-allowed"}`}
                >
                  <PhoneOff className="w-3.5 h-3.5" />Mark PRN
                </Button>
                {!prnEligibility?.eligible && prnEligibility && (
                  <div className="absolute right-0 top-full mt-1 z-50 bg-slate-800 text-white text-xs rounded-xl p-3 w-64 shadow-lg hidden group-hover:block">
                    <p className="font-semibold mb-2">PRN requirements not yet met:</p>
                    <ul className="space-y-1">
                      {Object.values(prnEligibility.requirements).map((req, i) => (
                        <li key={i} className={`flex items-start gap-1.5 ${req.met ? "text-green-300" : "text-red-300"}`}>
                          {req.met ? <CheckCircle2 className="w-3 h-3 mt-0.5 shrink-0" /> : <XCircle className="w-3 h-3 mt-0.5 shrink-0" />}
                          {req.label}
                          {!req.met && req.actual !== undefined && req.required !== undefined && (
                            <span className="text-slate-400">({req.actual ?? 0}/{req.required})</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Internal Notes Banner Box (preserved) ── */}
      <div className="rounded-2xl border border-amber-200/70 bg-amber-50/80 shadow-sm">
        <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2">
            <NotebookPen className="w-4 h-4 text-amber-600" />
            <span className="text-sm font-semibold text-amber-800">Internal Notes</span>
            <span className="text-xs text-amber-600 font-normal">(never appears on care plans — internal use only)</span>
          </div>
          <div className="flex items-center gap-2">
            {!bannerEditMode && (
              <Button
                variant="ghost"
                size="sm"
                className="h-6 text-xs text-amber-700 hover:text-amber-900 gap-1 px-2"
                onClick={() => { setBannerDraft(patient.chartBannerNotes || ""); setBannerEditMode(true); setBannerCollapsed(false); }}
              >
                <Pencil className="w-3 h-3" />Edit
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 text-amber-500 hover:text-amber-800"
              onClick={() => setBannerCollapsed(c => !c)}
            >
              {bannerCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </Button>
          </div>
        </div>
        {!bannerCollapsed && (
          <div className="px-4 pb-3">
            {bannerEditMode ? (
              <div className="space-y-2">
                <textarea
                  className="w-full text-sm text-amber-900 bg-white border border-amber-300 rounded-xl p-2 resize-none focus:outline-none focus:ring-1 focus:ring-amber-400"
                  rows={3}
                  value={bannerDraft}
                  onChange={(e) => setBannerDraft(e.target.value)}
                  placeholder="Add internal chart notes here…"
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button size="sm" className="h-7 text-xs bg-amber-600 hover:bg-amber-700" onClick={() => bannerMutation.mutate(bannerDraft)} disabled={bannerMutation.isPending}>
                    <Save className="w-3 h-3 mr-1" />{bannerMutation.isPending ? "Saving..." : "Save"}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setBannerEditMode(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              patient.chartBannerNotes ? (
                <p className="text-sm text-amber-900 whitespace-pre-wrap">{patient.chartBannerNotes}</p>
              ) : (
                <p className="text-sm text-amber-500 italic">No internal notes. Click Edit to add notes visible only to care team.</p>
              )
            )}
          </div>
        )}
      </div>

      {/* ── Communication Risk Alert Modal ── */}
      {commRisk?.isCommRisk && !commRiskDismissed && patient.status === "active" && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-orange-500" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900">Communication Risk</h3>
                <p className="text-sm text-slate-600 mt-1">
                  This patient has not been successfully reached since{" "}
                  <strong>{commRisk.lastSuccessfulContactDate ? new Date(commRisk.lastSuccessfulContactDate).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : "unknown"}</strong>.
                  {commRisk.daysSinceContact !== null && <span> That is <strong>{commRisk.daysSinceContact} days</strong> without successful contact.</span>}
                </p>
                <p className="text-sm text-orange-600 font-medium mt-2">Communication risk.</p>
              </div>
            </div>
            <div className="flex justify-end mt-5">
              <Button size="sm" variant="outline" onClick={() => commRiskDismissMut.mutate()} disabled={commRiskDismissMut.isPending} className="text-slate-600">
                <X className="w-3.5 h-3.5 mr-1" />Dismiss
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── PRN Confirmation Dialog ── */}
      {prnConfirmOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setPrnConfirmOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <PhoneOff className="w-5 h-5 text-red-500" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900">Mark Patient as PRN?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  This will move <strong>{patient.firstName} {patient.lastName}</strong> to April's review queue with a full communication history summary. This cannot be self-reversed.
                </p>
                {prnEligibility && (
                  <div className="mt-3 bg-slate-50 rounded-xl p-3 text-xs space-y-1">
                    <p className="font-semibold text-slate-700">Communication summary:</p>
                    <p className="text-slate-600">{prnEligibility.totalAttempts} total call attempts</p>
                    {prnEligibility.daysSinceContact !== null && <p className="text-slate-600">{prnEligibility.daysSinceContact} days since last successful contact</p>}
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <Button size="sm" variant="outline" onClick={() => setPrnConfirmOpen(false)}>Cancel</Button>
              <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white" onClick={() => prnSubmitMut.mutate()} disabled={prnSubmitMut.isPending}>
                <PhoneOff className="w-3.5 h-3.5 mr-1" />{prnSubmitMut.isPending ? "Submitting…" : "Confirm — Mark PRN"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Main Two-Column Layout: Scrollable Content + Notes Panel ── */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">

        {/* ── Left: Scrollable Content (8 cols) ── */}
        <div className="xl:col-span-8 space-y-8">

          {/* ═══ CLINICAL GROUP ═══ */}
          <div className="space-y-6">
            <div className="section-label flex items-center gap-2">
              <Heart className="w-3.5 h-3.5 text-[#6063ee]" />Clinical
            </div>

            {/* Overview / Demographics */}
            <section id="section-overview">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <FileText className="w-4.5 h-4.5 text-[#6063ee]" />Overview & Demographics
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <OverviewTab patient={patient} id={id} onCallPhone={() => setShowContactPanel(true)} canEdit={canEdit} />
              </div>
            </section>

            {/* Vitals KPI Card Row */}
            <section id="section-vitals">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Activity className="w-4.5 h-4.5 text-[#6063ee]" />Vitals
                </h2>
              </div>
              {/* Latest KPI strip */}
              {vitalsList.length > 0 && (() => {
                const latestByType = (type: string) => {
                  const matches = vitalsList.filter(v => v.vitalType === type);
                  if (!matches.length) return null;
                  return matches.sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())[0];
                };
                const bp = latestByType("blood_pressure");
                const hr = latestByType("heart_rate");
                const temp = latestByType("temperature");
                const o2 = latestByType("oxygen_saturation");
                const wt = latestByType("weight");
                const bmi = latestByType("bmi");
                const glucose = latestByType("glucose");
                const kpis = [
                  { label: "Blood Pressure", value: bp ? (bp.bpSystolic && bp.bpDiastolic ? `${bp.bpSystolic}/${bp.bpDiastolic}` : bp.value) : null, unit: "mmHg", icon: Activity, color: "text-[#6063ee]" },
                  { label: "Heart Rate", value: hr?.value ?? null, unit: "bpm", icon: Heart, color: "text-red-500" },
                  { label: "Temperature", value: temp?.value ?? null, unit: temp?.unit ?? "°F", icon: Zap, color: "text-amber-500" },
                  { label: "O₂ Sat", value: o2?.value ?? null, unit: "%", icon: Activity, color: "text-blue-500" },
                  { label: "Weight", value: wt?.value ?? null, unit: wt?.unit ?? "lbs", icon: Activity, color: "text-emerald-600" },
                  { label: "BMI", value: bmi?.value ?? null, unit: "", icon: Activity, color: "text-slate-600" },
                  { label: "Glucose", value: glucose?.value ?? null, unit: glucose?.unit ?? "mg/dL", icon: FlaskConical, color: "text-violet-600" },
                ].filter(k => k.value !== null);
                if (!kpis.length) return null;
                return (
                  <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-4">
                    {kpis.map(kpi => (
                      <div key={kpi.label} className="vital-card text-center">
                        <p className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${kpi.color}`}>{kpi.label}</p>
                        <p className="text-lg font-extrabold text-[#191c1e] leading-none">{kpi.value}</p>
                        {kpi.unit && <p className="text-[10px] text-[#414755] mt-0.5">{kpi.unit}</p>}
                      </div>
                    ))}
                  </div>
                );
              })()}
              <div className="glass-card-sm p-6">
                <VitalsTab id={id} />
              </div>
            </section>

            {/* Conditions */}
            <section id="section-conditions">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Heart className="w-4.5 h-4.5 text-[#6063ee]" />Conditions
                </h2>
              </div>
              <div className="clinical-insight-card p-6">
                <ConditionsTab id={id} />
              </div>
            </section>

            {/* Medications */}
            <section id="section-medications">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Pill className="w-4.5 h-4.5 text-[#6063ee]" />Medications
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <MedicationsTab id={id} />
              </div>
            </section>

            {/* Allergies */}
            <section id="section-allergies">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <AlertTriangle className="w-4.5 h-4.5 text-[#6063ee]" />Allergies
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <AllergiesTab id={id} />
              </div>
            </section>

            {/* Health Trends */}
            <section id="section-trends">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <TrendingUp className="w-4.5 h-4.5 text-[#6063ee]" />Health Trends
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <HealthTrendsTab id={id} />
              </div>
            </section>

            {/* Insurance */}
            <section id="section-insurance">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Shield className="w-4.5 h-4.5 text-[#6063ee]" />Insurance
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <InsuranceTab id={id} />
              </div>
            </section>
          </div>

          {/* ═══ PROGRAMS GROUP ═══ */}
          <div className="space-y-6">
            <div className="section-label flex items-center gap-2">
              <ClipboardList className="w-3.5 h-3.5 text-emerald-600" />Programs
            </div>

            {/* Enrollments */}
            <section id="section-enrollments">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <ClipboardList className="w-4.5 h-4.5 text-emerald-600" />Enrollments
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <EnrollmentsTab id={id} patient={patient} />
              </div>
            </section>

            {/* Care Plans */}
            <section id="section-care-plans">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <FileText className="w-4.5 h-4.5 text-emerald-600" />Care Plans
                </h2>
              </div>
              <div className="clinical-insight-card p-6">
                <CarePlansTab id={id} />
              </div>
            </section>

            {/* SMART Goals */}
            <section id="section-smart-goals">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Target className="w-4.5 h-4.5 text-emerald-600" />SMART Goals
                </h2>
              </div>
              <div className="clinical-insight-card p-6">
                <SmartGoalsTab id={id} />
              </div>
            </section>

            {/* Time Logs */}
            <section id="section-time-logs">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Clock className="w-4.5 h-4.5 text-emerald-600" />Time Logs
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <TimeLogsTab id={id} />
              </div>
            </section>

            {/* SDOH */}
            <section id="section-sdoh">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Home className="w-4.5 h-4.5 text-emerald-600" />SDOH Assessment
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <SDOHTab id={id} />
              </div>
            </section>

            {/* ACP */}
            <section id="section-acp">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <ScrollText className="w-4.5 h-4.5 text-emerald-600" />Advance Care Planning
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <ACPTab id={id} />
              </div>
            </section>

            {/* Screenings */}
            <section id="section-screenings">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Stethoscope className="w-4.5 h-4.5 text-emerald-600" />Screenings
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <ScreeningsTab id={id} />
              </div>
            </section>

            {/* COA + Needs Tracker */}
            <section id="section-coa">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <ClipboardCheckIcon className="w-4.5 h-4.5 text-emerald-600" />Clinical Outcome Analyses & Needs
                </h2>
              </div>
              <div className="glass-card-sm p-6 space-y-6">
                <COASection id={id} />
                <NeedsTrackerSection id={id} />
              </div>
            </section>

            {/* Team Notes */}
            <section id="section-team-notes">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <MessageSquare className="w-4.5 h-4.5 text-emerald-600" />Team Notes
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <TeamNotesTab id={id} />
              </div>
            </section>

            {/* RPM */}
            <section id="section-rpm">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Zap className="w-4.5 h-4.5 text-emerald-600" />RPM
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <RpmTab id={id} patient={patient} />
              </div>
            </section>
          </div>

          {/* ═══ RECORDS GROUP ═══ */}
          <div className="space-y-6">
            <div className="section-label flex items-center gap-2">
              <FolderOpen className="w-3.5 h-3.5 text-amber-600" />Records
            </div>

            {/* Encounters */}
            <section id="section-encounters">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Calendar className="w-4.5 h-4.5 text-amber-600" />Encounters
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <EncountersTab id={id} />
              </div>
            </section>

            {/* Procedures */}
            <section id="section-procedures">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Scissors className="w-4.5 h-4.5 text-amber-600" />Procedures
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <ProceduresTab id={id} />
              </div>
            </section>

            {/* Immunizations */}
            <section id="section-immunizations">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Syringe className="w-4.5 h-4.5 text-amber-600" />Immunizations
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <ImmunizationsTab id={id} />
              </div>
            </section>

            {/* Labs */}
            <section id="section-labs">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <FlaskConical className="w-4.5 h-4.5 text-amber-600" />Lab Results
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <LabResultsTab id={id} />
              </div>
            </section>

            {/* Referrals */}
            <section id="section-referrals">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <Send className="w-4.5 h-4.5 text-amber-600" />Referrals
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <ReferralsTab id={id} />
              </div>
            </section>

            {/* Documents */}
            <section id="section-documents">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-heading flex items-center gap-2">
                  <FolderOpen className="w-4.5 h-4.5 text-amber-600" />Documents
                </h2>
              </div>
              <div className="glass-card-sm p-6">
                <DocumentsTab id={id} />
              </div>
            </section>
          </div>

        </div>

        {/* ── Right: Patient Notes Panel (4 cols) ── */}
        <div className="xl:col-span-4">
          <PatientNotesPanel id={id} />
        </div>

      </div>

      {/* ── Contact Panel (Call + SMS) ── */}
      {patient && (
        <PatientContactPanel
          open={showContactPanel}
          onClose={() => setShowContactPanel(false)}
          patient={patient}
          patientId={id!}
        />
      )}
    </div>
  );
}

// ─── SDOH Screening Tab ──────────────────────────────────────────────────────

const SDOH_DOMAINS = [
  {
    key: "foodInsecurity" as const,
    notesKey: "foodNotes" as const,
    label: "Food Insecurity",
    question: "Within the past 12 months, did you worry that your food would run out before you could get more?",
    zCode: "Z59.41",
    zLabel: "Food insecurity",
    icon: Apple,
    color: "orange",
  },
  {
    key: "housingInsecurity" as const,
    notesKey: "housingNotes" as const,
    label: "Housing Instability",
    question: "Do you have concerns about your housing situation (eviction, unsafe conditions, homelessness)?",
    zCode: "Z59.10",
    zLabel: "Inadequate housing",
    icon: Home,
    color: "amber",
  },
  {
    key: "transportationNeeds" as const,
    notesKey: "transportationNotes" as const,
    label: "Transportation",
    question: "Do you have reliable transportation to medical appointments and essential errands?",
    zCode: "Z59.82",
    zLabel: "Transportation insecurity",
    icon: Truck,
    color: "blue",
  },
  {
    key: "utilityDifficulties" as const,
    notesKey: "utilityNotes" as const,
    label: "Utility Difficulties",
    question: "In the past 12 months, have you had trouble paying for utilities (heat, electricity, phone)?",
    zCode: "Z59.89",
    zLabel: "Utility insecurity",
    icon: Zap,
    color: "yellow",
  },
  {
    key: "interpersonalSafety" as const,
    notesKey: "safetyNotes" as const,
    label: "Interpersonal Safety",
    question: "Do you feel safe in your current living situation and relationships?",
    zCode: "Z63.0",
    zLabel: "Problems in relationship with spouse or partner",
    icon: ShieldAlert,
    color: "red",
  },
] as const;

type DomainResponse = "yes" | "no" | "unsure" | "declined" | "";

interface SdohFormState {
  foodInsecurity: DomainResponse;
  foodNotes: string;
  housingInsecurity: DomainResponse;
  housingNotes: string;
  transportationNeeds: DomainResponse;
  transportationNotes: string;
  utilityDifficulties: DomainResponse;
  utilityNotes: string;
  interpersonalSafety: DomainResponse;
  safetyNotes: string;
  interventions: string;
}

const EMPTY_SDOH_FORM: SdohFormState = {
  foodInsecurity: "", foodNotes: "",
  housingInsecurity: "", housingNotes: "",
  transportationNeeds: "", transportationNotes: "",
  utilityDifficulties: "", utilityNotes: "",
  interpersonalSafety: "", safetyNotes: "",
  interventions: "",
};

function computeZCodes(form: SdohFormState): string {
  const codes: string[] = [];
  if (form.foodInsecurity === "yes") codes.push("Z59.41");
  if (form.housingInsecurity === "yes") codes.push("Z59.10");
  if (form.transportationNeeds === "yes") codes.push("Z59.82");
  if (form.utilityDifficulties === "yes") codes.push("Z59.89");
  if (form.interpersonalSafety === "yes") codes.push("Z63.0");
  return codes.join(", ");
}

function computeOverallStatus(form: SdohFormState): string {
  const responses = [form.foodInsecurity, form.housingInsecurity, form.transportationNeeds, form.utilityDifficulties, form.interpersonalSafety];
  if (responses.every(r => r === "")) return "pending";
  if (responses.some(r => r === "yes")) return "needs_intervention";
  if (responses.every(r => r === "declined")) return "declined";
  if (responses.some(r => r === "" || r === "unsure")) return "pending";
  return "no_concerns";
}

function sdohToForm(a: SdohAssessment): SdohFormState {
  return {
    foodInsecurity: (a.foodInsecurity as DomainResponse) || "",
    foodNotes: a.foodNotes || "",
    housingInsecurity: (a.housingInsecurity as DomainResponse) || "",
    housingNotes: a.housingNotes || "",
    transportationNeeds: (a.transportationNeeds as DomainResponse) || "",
    transportationNotes: a.transportationNotes || "",
    utilityDifficulties: (a.utilityDifficulties as DomainResponse) || "",
    utilityNotes: a.utilityNotes || "",
    interpersonalSafety: (a.interpersonalSafety as DomainResponse) || "",
    safetyNotes: a.safetyNotes || "",
    interventions: a.interventions || "",
  };
}

const STATUS_BADGE: Record<string, string> = {
  no_concerns: "bg-green-100 text-green-800 border-green-200",
  needs_intervention: "bg-red-100 text-red-800 border-red-200",
  pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
  declined: "bg-slate-100 text-slate-700 border-slate-200",
};
const STATUS_LABEL: Record<string, string> = {
  no_concerns: "No Concerns",
  needs_intervention: "Needs Intervention",
  pending: "Screening Pending",
  declined: "Declined",
};

const RESP_BTN = (val: DomainResponse, current: DomainResponse, onClick: () => void) => {
  const active = val === current;
  const styles: Record<DomainResponse, string> = {
    yes: active ? "bg-red-500 text-white border-red-500" : "border-slate-200 text-slate-600 hover:bg-red-50",
    no: active ? "bg-green-500 text-white border-green-500" : "border-slate-200 text-slate-600 hover:bg-green-50",
    unsure: active ? "bg-amber-400 text-white border-amber-400" : "border-slate-200 text-slate-600 hover:bg-amber-50",
    declined: active ? "bg-slate-500 text-white border-slate-500" : "border-slate-200 text-slate-600 hover:bg-slate-50",
    "": "border-slate-200 text-slate-600",
  };
  const icons: Record<DomainResponse, typeof CheckCircle2> = {
    yes: XCircle,
    no: CheckCircle2,
    unsure: HelpCircle,
    declined: MinusCircle,
    "": HelpCircle,
  };
  const labels: Record<DomainResponse, string> = { yes: "Yes", no: "No", unsure: "Unsure", declined: "Declined", "": "" };
  const Icon = icons[val];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${styles[val]}`}
    >
      <Icon className="w-3.5 h-3.5" />{labels[val]}
    </button>
  );
};

function SDOHTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<SdohFormState>(EMPTY_SDOH_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);

  const { data: assessments = [], isLoading } = useQuery<SdohAssessment[]>({
    queryKey: ["/api/clinical/patients", id, "sdoh"],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/sdoh`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const latest = assessments[0] || null;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        zCodes: computeZCodes(form),
        overallStatus: computeOverallStatus(form),
      };
      if (editingId) {
        const res = await adminFetch(`/api/clinical/sdoh/${editingId}`, { method: "PUT", body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      } else {
        const res = await adminFetch(`/api/clinical/patients/${id}/sdoh`, { method: "POST", body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "sdoh"] });
      toast({ title: "SDOH assessment saved" });
      setEditing(false);
      setEditingId(null);
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function startNew() {
    setForm(EMPTY_SDOH_FORM);
    setEditingId(null);
    setEditing(true);
  }

  function startEdit(a: SdohAssessment) {
    setForm(sdohToForm(a));
    setEditingId(a.id);
    setEditing(true);
  }

  function setDomain(key: keyof SdohFormState, val: string) {
    setForm(prev => ({ ...prev, [key]: val }));
  }

  if (isLoading) return <div className="p-6 text-slate-500 text-sm">Loading SDOH data...</div>;

  return (
    <div className="space-y-4 mt-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-900">Social Determinants of Health Screening</h3>
          <p className="text-xs text-slate-500 mt-0.5">CMS-mandated 5-domain screening · Effective January 2025</p>
        </div>
        {!editing && (
          <Button size="sm" onClick={startNew} className="gap-1">
            <Plus className="w-4 h-4" /> New Assessment
          </Button>
        )}
      </div>

      {/* Current Status Banner */}
      {!editing && latest && (
        <div className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border ${STATUS_BADGE[latest.overallStatus || "pending"]}`}>
          <span className="text-sm font-semibold">{STATUS_LABEL[latest.overallStatus || "pending"]}</span>
          {latest.zCodes && (
            <span className="text-xs font-mono opacity-75">Z-codes: {latest.zCodes}</span>
          )}
          <span className="ml-auto text-xs opacity-60">
            Last screened: {latest.assessedAt ? new Date(latest.assessedAt).toLocaleDateString() : "—"}
          </span>
          <Button size="sm" variant="outline" onClick={() => startEdit(latest)} className="gap-1 h-7 text-xs border-current">
            <Edit className="w-3 h-3" /> Edit
          </Button>
        </div>
      )}

      {/* No assessment yet */}
      {!editing && !latest && (
        <Card className="border-dashed border-amber-300 bg-amber-50">
          <CardContent className="p-5 text-center">
            <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-amber-800">No SDOH screening on record</p>
            <p className="text-xs text-amber-600 mt-1">CMS requires screening across 5 domains for all Medicare/Medicaid patients. Click "New Assessment" to begin.</p>
          </CardContent>
        </Card>
      )}

      {/* Assessment Form */}
      {editing && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{editingId ? "Edit Assessment" : "New SDOH Screening"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {SDOH_DOMAINS.map(domain => {
              const Icon = domain.icon;
              const val = form[domain.key] as DomainResponse;
              const notes = form[domain.notesKey] as string;
              return (
                <div key={domain.key} className="border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <Icon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-slate-800">{domain.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{domain.question}</p>
                    </div>
                    {val === "yes" && (
                      <Badge className="text-[10px] bg-red-100 text-red-700 border-red-200 shrink-0">
                        {domain.zCode} · {domain.zLabel}
                      </Badge>
                    )}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {(["yes", "no", "unsure", "declined"] as DomainResponse[]).map(r =>
                      RESP_BTN(r, val, () => setDomain(domain.key, r))
                    )}
                  </div>
                  {(val === "yes" || val === "unsure") && (
                    <Textarea
                      placeholder={`Notes for ${domain.label.toLowerCase()}...`}
                      rows={2}
                      value={notes}
                      className="text-xs"
                      onChange={e => setDomain(domain.notesKey, e.target.value)}
                    />
                  )}
                </div>
              );
            })}

            {/* Z-codes preview */}
            {computeZCodes(form) && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="text-xs font-medium text-slate-600 mb-1">Auto-generated ICD-10 Z-codes</p>
                <p className="text-xs font-mono text-slate-800">{computeZCodes(form)}</p>
              </div>
            )}

            {/* Interventions */}
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Interventions / Referrals</label>
              <Textarea
                placeholder="Document interventions, community referrals, resources provided..."
                rows={3}
                value={form.interventions}
                onChange={e => setDomain("interventions", e.target.value)}
              />
            </div>

            <div className="flex gap-3 pt-2">
              <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="gap-1">
                <Save className="w-4 h-4" />{saveMutation.isPending ? "Saving..." : "Save Assessment"}
              </Button>
              <Button variant="outline" onClick={() => { setEditing(false); setEditingId(null); }}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assessment History */}
      {assessments.length > 1 && (
        <div>
          <h4 className="text-sm font-medium text-slate-700 mb-2">Previous Assessments</h4>
          <div className="space-y-2">
            {assessments.slice(1).map(a => (
              <div key={a.id} className="flex items-center gap-3 px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-600">
                <span className={`px-2 py-0.5 rounded-full border font-medium ${STATUS_BADGE[a.overallStatus || "pending"]}`}>
                  {STATUS_LABEL[a.overallStatus || "pending"]}
                </span>
                <span>{a.assessedAt ? new Date(a.assessedAt).toLocaleDateString() : "—"}</span>
                {a.zCodes && <span className="font-mono text-slate-400">{a.zCodes}</span>}
                <Button size="sm" variant="ghost" onClick={() => startEdit(a)} className="ml-auto h-6 text-xs gap-1">
                  <Edit className="w-3 h-3" /> View
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Advanced Care Planning (ACP) Tab ────────────────────────────────────────

const CODE_STATUS_OPTIONS = [
  { value: "full_code", label: "Full Code" },
  { value: "dnr", label: "DNR — Do Not Resuscitate" },
  { value: "dni", label: "DNI — Do Not Intubate" },
  { value: "dnr_dni", label: "DNR/DNI" },
  { value: "comfort_care", label: "Comfort Care Only" },
  { value: "limited", label: "Limited Interventions" },
];

const DIRECTIVE_STATUS_OPTIONS = [
  { value: "on_file", label: "On File" },
  { value: "not_on_file", label: "Not On File" },
  { value: "pending", label: "Pending" },
  { value: "unknown", label: "Unknown" },
];

const POLST_STATUS_OPTIONS = [
  { value: "completed", label: "Completed" },
  { value: "not_completed", label: "Not Completed" },
  { value: "declined", label: "Patient Declined" },
  { value: "unknown", label: "Unknown" },
];

function codeStatusBadge(val: string | null | undefined) {
  if (!val || val === "full_code") return <Badge className="bg-green-100 text-green-800 border-green-200">Full Code</Badge>;
  if (val === "comfort_care") return <Badge className="bg-purple-100 text-purple-800 border-purple-200">Comfort Care</Badge>;
  return <Badge className="bg-red-100 text-red-800 border-red-200">{CODE_STATUS_OPTIONS.find(o => o.value === val)?.label || val}</Badge>;
}

function ACPTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<AcpRecord>>({});

  const { data: record, isLoading } = useQuery<AcpRecord | null>({
    queryKey: ["/api/clinical/patients", id, "acp"],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/acp`);
      if (!res.ok) return null;
      return res.json();
    },
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/acp`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "acp"] });
      toast({ title: "ACP record saved" });
      setEditing(false);
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function startEdit() {
    setForm(record || {});
    setEditing(true);
  }

  function setField(key: keyof AcpRecord, val: string) {
    setForm(prev => ({ ...prev, [key]: val }));
  }

  if (isLoading) return <div className="p-6 text-slate-500 text-sm">Loading ACP data...</div>;

  const display = record;

  return (
    <div className="space-y-4 mt-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-900">Advanced Care Planning</h3>
          <p className="text-xs text-slate-500 mt-0.5">Code status, advance directives, healthcare proxy, and goals of care</p>
        </div>
        {!editing && (
          <Button size="sm" onClick={startEdit} className="gap-1">
            {display ? <><Edit className="w-4 h-4" /> Edit</> : <><Plus className="w-4 h-4" /> Add ACP Record</>}
          </Button>
        )}
      </div>

      {/* View Mode */}
      {!editing && display && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Code Status & Directives</CardTitle></CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">
              <div>
                <p className="text-xs text-slate-500 mb-1">Code Status</p>
                {codeStatusBadge(display.codeStatus)}
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Advance Directive</p>
                <p className="text-sm font-medium">{DIRECTIVE_STATUS_OPTIONS.find(o => o.value === display.advanceDirectiveStatus)?.label || "Unknown"}</p>
                {display.advanceDirectiveType && <p className="text-xs text-slate-400">{display.advanceDirectiveType}{display.advanceDirectiveDate ? ` · ${new Date(display.advanceDirectiveDate).toLocaleDateString()}` : ""}</p>}
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">POLST</p>
                <p className="text-sm">{POLST_STATUS_OPTIONS.find(o => o.value === display.polstStatus)?.label || "Unknown"}</p>
                {display.polstDate && <p className="text-xs text-slate-400">{new Date(display.polstDate).toLocaleDateString()}</p>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Healthcare Proxy</CardTitle></CardHeader>
            <CardContent className="px-4 pb-4 space-y-2">
              {display.healthcareProxyName ? (
                <>
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-slate-400" />
                    <div>
                      <p className="text-sm font-medium">{display.healthcareProxyName}</p>
                      {display.healthcareProxyRelationship && <p className="text-xs text-slate-400">{display.healthcareProxyRelationship}</p>}
                    </div>
                  </div>
                  {display.healthcareProxyPhone && <p className="text-sm text-slate-600">{display.healthcareProxyPhone}</p>}
                </>
              ) : (
                <p className="text-sm text-slate-400 italic">No healthcare proxy on record</p>
              )}
            </CardContent>
          </Card>

          {(display.goalsOfCareSummary || display.goalsOfCareDate) && (
            <Card className="md:col-span-2">
              <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Goals of Care</CardTitle></CardHeader>
              <CardContent className="px-4 pb-4">
                {display.goalsOfCareDate && <p className="text-xs text-slate-400 mb-1">Conversation date: {new Date(display.goalsOfCareDate).toLocaleDateString()}</p>}
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{display.goalsOfCareSummary || "—"}</p>
              </CardContent>
            </Card>
          )}

          {display.notes && (
            <Card className="md:col-span-2">
              <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Notes</CardTitle></CardHeader>
              <CardContent className="px-4 pb-4">
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{display.notes}</p>
              </CardContent>
            </Card>
          )}

          <div className="md:col-span-2 flex gap-4 text-xs text-slate-400">
            {display.lastReviewDate && <span>Last reviewed: {new Date(display.lastReviewDate).toLocaleDateString()}</span>}
            {display.nextReviewDate && <span>Next review: {new Date(display.nextReviewDate).toLocaleDateString()}</span>}
          </div>
        </div>
      )}

      {/* No record */}
      {!editing && !display && (
        <Card className="border-dashed border-blue-300 bg-blue-50">
          <CardContent className="p-5 text-center">
            <ScrollText className="w-8 h-8 text-blue-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-blue-800">No ACP record on file</p>
            <p className="text-xs text-blue-600 mt-1">Document code status, advance directives, healthcare proxy, and goals of care conversations.</p>
          </CardContent>
        </Card>
      )}

      {/* Edit Form */}
      {editing && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">ACP Record</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Code Status */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Code Status</label>
                <Select value={form.codeStatus || "full_code"} onValueChange={v => setField("codeStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CODE_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              {/* Advance Directive */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Advance Directive Status</label>
                <Select value={form.advanceDirectiveStatus || "unknown"} onValueChange={v => setField("advanceDirectiveStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{DIRECTIVE_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Directive Type (e.g., Living Will, POLST)</label>
                <Input placeholder="e.g., Living Will" value={form.advanceDirectiveType || ""} onChange={e => setField("advanceDirectiveType", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Directive Date</label>
                <Input type="date" value={form.advanceDirectiveDate || ""} onChange={e => setField("advanceDirectiveDate", e.target.value)} />
              </div>

              {/* POLST */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">POLST Status</label>
                <Select value={form.polstStatus || "unknown"} onValueChange={v => setField("polstStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{POLST_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">POLST Date</label>
                <Input type="date" value={form.polstDate || ""} onChange={e => setField("polstDate", e.target.value)} />
              </div>

              {/* Healthcare Proxy */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Healthcare Proxy Name</label>
                <Input placeholder="Full name" value={form.healthcareProxyName || ""} onChange={e => setField("healthcareProxyName", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Proxy Relationship</label>
                <Input placeholder="e.g., Spouse, Child, Sibling" value={form.healthcareProxyRelationship || ""} onChange={e => setField("healthcareProxyRelationship", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Proxy Phone</label>
                <Input placeholder="(555) 555-5555" value={form.healthcareProxyPhone || ""} onChange={e => setField("healthcareProxyPhone", e.target.value)} />
              </div>

              {/* Goals of Care */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Goals of Care Conversation Date</label>
                <Input type="date" value={form.goalsOfCareDate || ""} onChange={e => setField("goalsOfCareDate", e.target.value)} />
              </div>

              {/* Review Dates */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Last Review Date</label>
                <Input type="date" value={form.lastReviewDate || ""} onChange={e => setField("lastReviewDate", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Next Review Date</label>
                <Input type="date" value={form.nextReviewDate || ""} onChange={e => setField("nextReviewDate", e.target.value)} />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Goals of Care Summary</label>
              <Textarea placeholder="Document the patient's goals, wishes, and values discussed..." rows={3} value={form.goalsOfCareSummary || ""} onChange={e => setField("goalsOfCareSummary", e.target.value)} />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Additional Notes</label>
              <Textarea placeholder="Any additional clinical notes..." rows={2} value={form.notes || ""} onChange={e => setField("notes", e.target.value)} />
            </div>

            <div className="flex gap-3 pt-1">
              <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending} className="gap-1">
                <Save className="w-4 h-4" />{saveMut.isPending ? "Saving..." : "Save ACP Record"}
              </Button>
              <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── Team Notes / Handoff Notes Tab ──────────────────────────────────────────

interface CareTeamMessage {
  id: number;
  patientId: number;
  authorId: number;
  authorName: string;
  message: string;
  messageType: string;
  isPinned: boolean;
  createdAt: string;
}

const MESSAGE_TYPES = [
  { value: "consult_note", label: "Consult Note", color: "bg-violet-100 text-violet-700", group: "Consult Notes", description: "RD, pharmacist, specialist consults" },
  { value: "care_team", label: "Care Team Note", color: "bg-blue-100 text-blue-700", group: "Care Team Notes", description: "Outside provider updates" },
  { value: "support_social", label: "Support / Social", color: "bg-green-100 text-green-700", group: "Support / Social Notes", description: "Family, caregivers, SDOH context" },
  { value: "handoff", label: "Handoff", color: "bg-teal-100 text-teal-700", group: "Other", description: "Shift handoff notes" },
  { value: "alert", label: "Alert", color: "bg-red-100 text-red-700", group: "Other", description: "Urgent care team alerts" },
  { value: "follow-up", label: "Follow-up", color: "bg-amber-100 text-amber-700", group: "Other", description: "Follow-up reminders" },
  { value: "note", label: "General Note", color: "bg-slate-100 text-slate-700", group: "Other", description: "General note" },
];

function TypeBadge({ type }: { type: string }) {
  const t = MESSAGE_TYPES.find(m => m.value === type) ?? MESSAGE_TYPES[0];
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${t.color}`}>{t.label}</span>;
}

// ─── Documents Tab ────────────────────────────────────────────────────────────

interface PatientDocumentRecord {
  id: number;
  patientId: number;
  filename: string;
  originalName: string;
  mimeType: string;
  fileSizeBytes: number;
  category: string;
  description: string | null;
  uploadedByName: string | null;
  createdAt: string;
}

const DOC_CATEGORIES = [
  { value: "general", label: "General" },
  { value: "lab_result", label: "Lab Result" },
  { value: "referral", label: "Referral" },
  { value: "authorization", label: "Authorization" },
  { value: "care_plan", label: "Care Plan" },
  { value: "consent", label: "Consent Form" },
  { value: "clinical_note", label: "Clinical Note" },
  { value: "insurance", label: "Insurance" },
  { value: "other", label: "Other" },
];

function DocumentsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const patientId = parseInt(id);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [docCategory, setDocCategory] = useState("general");
  const [docDescription, setDocDescription] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const { data: docs = [], isLoading, refetch } = useQuery<PatientDocumentRecord[]>({
    queryKey: ["/api/clinical/patients", patientId, "documents"],
    queryFn: () => adminFetch(`/api/clinical/patients/${patientId}/documents`).then(r => r.json()),
  });

  const deleteMutation = useMutation({
    mutationFn: async (docId: number) => {
      const res = await adminFetch(`/api/clinical/patients/${patientId}/documents/${docId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "documents"] });
      toast({ title: "Document deleted" });
    },
    onError: (e: Error) => toast({ title: "Failed to delete", description: e.message, variant: "destructive" }),
  });

  async function handleUpload() {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const base64 = (ev.target?.result as string).split(",")[1];
        const res = await adminFetch(`/api/clinical/patients/${patientId}/documents`, {
          method: "POST",
          body: JSON.stringify({
            filename: selectedFile.name,
            originalName: selectedFile.name,
            mimeType: selectedFile.type || "application/octet-stream",
            fileSizeBytes: selectedFile.size,
            category: docCategory,
            description: docDescription || null,
            fileData: base64,
          }),
        });
        if (!res.ok) {
          const err = await res.text();
          toast({ title: "Upload failed", description: err, variant: "destructive" });
        } else {
          toast({ title: "Document uploaded" });
          setUploadOpen(false);
          setSelectedFile(null);
          setDocDescription("");
          setDocCategory("general");
          refetch();
        }
        setUploading(false);
      };
      reader.readAsDataURL(selectedFile);
    } catch (e: any) {
      toast({ title: "Upload failed", description: e.message, variant: "destructive" });
      setUploading(false);
    }
  }

  function formatSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  return (
    <div className="space-y-4 py-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-800">Patient Documents</h3>
          <p className="text-xs text-slate-500 mt-0.5">{docs.length} document{docs.length !== 1 ? "s" : ""} on file</p>
        </div>
        <Button className="gap-2" size="sm" onClick={() => setUploadOpen(true)}>
          <Upload className="w-4 h-4" />Upload Document
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-slate-400 text-sm">Loading documents…</div>
      ) : docs.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm font-medium">No documents uploaded yet</p>
          <p className="text-xs mt-1">Upload lab results, referrals, authorizations, and other patient files</p>
        </div>
      ) : (
        <div className="space-y-2">
          {docs.map(doc => (
            <div key={doc.id} className="flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-lg hover:border-slate-300 transition-colors">
              <div className="w-8 h-8 bg-blue-50 rounded flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{doc.originalName || doc.filename}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-slate-400">{DOC_CATEGORIES.find(c => c.value === doc.category)?.label || doc.category}</span>
                  <span className="text-xs text-slate-300">·</span>
                  <span className="text-xs text-slate-400">{formatSize(doc.fileSizeBytes)}</span>
                  {doc.uploadedByName && (
                    <>
                      <span className="text-xs text-slate-300">·</span>
                      <span className="text-xs text-slate-400">by {doc.uploadedByName}</span>
                    </>
                  )}
                  <span className="text-xs text-slate-300">·</span>
                  <span className="text-xs text-slate-400">{new Date(doc.createdAt).toLocaleDateString()}</span>
                </div>
                {doc.description && <p className="text-xs text-slate-500 mt-0.5 truncate">{doc.description}</p>}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={`/api/clinical/patients/${patientId}/documents/${doc.id}/download`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center h-7 w-7 rounded hover:bg-slate-100 text-slate-500 hover:text-blue-600 transition-colors"
                  title="Download"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  className="inline-flex items-center justify-center h-7 w-7 rounded hover:bg-slate-100 text-slate-400 hover:text-red-500 transition-colors"
                  onClick={() => deleteMutation.mutate(doc.id)}
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader><DialogTitle>Upload Document</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">File *</label>
              <input
                type="file"
                className="block w-full text-sm text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-slate-200 file:text-sm file:font-medium file:bg-slate-50 hover:file:bg-slate-100 cursor-pointer"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
              {selectedFile && (
                <p className="text-xs text-slate-500 mt-1">{selectedFile.name} — {formatSize(selectedFile.size)}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Category</label>
              <select
                value={docCategory}
                onChange={e => setDocCategory(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {DOC_CATEGORIES.map(c => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Description (optional)</label>
              <Input
                placeholder="e.g., CBC results from 03/01/2026"
                value={docDescription}
                onChange={e => setDocDescription(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
              <Button onClick={handleUpload} disabled={!selectedFile || uploading} className="gap-2">
                <Upload className="w-4 h-4" />
                {uploading ? "Uploading…" : "Upload"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Encounters + Appointments Tab ───────────────────────────────────────────

function EncountersTab({ id }: { id: string }) {
  const [encPage, setEncPage] = useState(1);
  const [apptPage, setApptPage] = useState(1);
  const perPage = 10;

  const { data, isLoading } = useQuery<{ encounters: any[]; appointments: any[] }>({
    queryKey: ['/api/clinical/patients', id, 'encounters'],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/encounters`).then(r => r.json()),
  });

  const sortedEncounters = (data?.encounters || []).slice().sort((a: any, b: any) =>
    new Date(b.startDate || 0).getTime() - new Date(a.startDate || 0).getTime()
  );
  const sortedAppointments = (data?.appointments || []).slice().sort((a: any, b: any) =>
    new Date(b.startDate || 0).getTime() - new Date(a.startDate || 0).getTime()
  );

  const encTotal = sortedEncounters.length;
  const encTotalPages = Math.ceil(encTotal / perPage);
  const encSlice = sortedEncounters.slice((encPage - 1) * perPage, encPage * perPage);
  const apptTotal = sortedAppointments.length;
  const apptTotalPages = Math.ceil(apptTotal / perPage);
  const apptSlice = sortedAppointments.slice((apptPage - 1) * perPage, apptPage * perPage);

  const Pagination = ({ page, totalPages, total, setPage }: { page: number; totalPages: number; total: number; setPage: (p: number) => void }) => {
    if (totalPages <= 1) return null;
    return (
      <div className="flex items-center justify-between pt-3 border-t mt-2">
        <span className="text-xs text-slate-500">Showing {(page - 1) * perPage + 1}–{Math.min(page * perPage, total)} of {total}</span>
        <div className="flex items-center gap-1">
          <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1} className="px-2.5 py-1 text-xs border rounded hover:bg-slate-50 disabled:opacity-40">Previous</button>
          <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages} className="px-2.5 py-1 text-xs border rounded hover:bg-slate-50 disabled:opacity-40">Next</button>
        </div>
      </div>
    );
  };

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading encounters…</p>;

  return (
    <div className="space-y-4">
      <Card className="border shadow-sm">
        <CardHeader className="pb-3 border-b bg-slate-50/80">
          <CardTitle className="text-sm flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-blue-600" /> Encounters
            <span className="text-xs text-slate-400 font-normal">({encTotal})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {encTotal === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">No encounters recorded — run a TC sync to pull visit history.</div>
          ) : (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-slate-50">
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Type</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Description</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">ICD-10</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Date</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Status</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Provider</th>
                    </tr>
                  </thead>
                  <tbody>
                    {encSlice.map((enc: any) => (
                      <tr key={enc.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 text-xs capitalize">{enc.encounterType?.replace(/-/g, " ") || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{enc.description || enc.reasonDisplay || "—"}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{enc.reasonCode || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{enc.startDate ? new Date(enc.startDate).toLocaleDateString() : "—"}</td>
                        <td className="py-2.5 px-3 text-xs capitalize">{enc.status || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{enc.provider || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 pb-3"><Pagination page={encPage} totalPages={encTotalPages} total={encTotal} setPage={setEncPage} /></div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border shadow-sm">
        <CardHeader className="pb-3 border-b bg-slate-50/80">
          <CardTitle className="text-sm flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" /> Appointments
            <span className="text-xs text-slate-400 font-normal">({apptTotal})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {apptTotal === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">No appointments found.</div>
          ) : (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-slate-50">
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Type</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Description</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Date</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Comment</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Participant</th>
                      <th className="text-left py-2.5 px-3 text-xs font-semibold text-slate-600">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apptSlice.map((appt: any) => (
                      <tr key={appt.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 text-xs capitalize">{appt.serviceType?.replace(/-/g, " ") || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{appt.description || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{appt.startDate ? new Date(appt.startDate).toLocaleDateString() : "—"}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{appt.comment || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{[appt.participantName, appt.participantRole].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            appt.status === "fulfilled" || appt.status === "completed" ? "bg-green-50 text-green-700 border border-green-200" :
                            appt.status === "cancelled" || appt.status === "noshow" ? "bg-red-50 text-red-700 border border-red-200" :
                            appt.status === "pending" ? "bg-blue-50 text-blue-600 border border-blue-200" :
                            "bg-slate-50 text-slate-500 border border-slate-200"
                          }`}>{appt.status || "—"}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 pb-3"><Pagination page={apptPage} totalPages={apptTotalPages} total={apptTotal} setPage={setApptPage} /></div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Team Notes / Handoff Notes Tab ──────────────────────────────────────────

function TeamNotesTab({ id }: { id: string }) {
  const { toast } = useToast();
  const patientId = parseInt(id);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("consult_note");

  const { data: messages = [], isLoading } = useQuery<CareTeamMessage[]>({
    queryKey: ["/api/clinical/patients", patientId, "messages"],
    queryFn: () => adminFetch(`/api/clinical/patients/${patientId}/messages`).then(r => r.json()),
  });

  const postMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${patientId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: message.trim(), messageType }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setMessage("");
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to post note", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (msgId: number) => {
      const res = await adminFetch(`/api/clinical/messages/${msgId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to delete note", description: err.message, variant: "destructive" });
    },
  });

  const pinMutation = useMutation({
    mutationFn: async ({ msgId, isPinned }: { msgId: number; isPinned: boolean }) => {
      const res = await adminFetch(`/api/clinical/messages/${msgId}/pin`, {
        method: "PUT",
        body: JSON.stringify({ isPinned }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to pin note", description: err.message, variant: "destructive" });
    },
  });

  const pinned = messages.filter(m => m.isPinned);
  const unpinned = messages.filter(m => !m.isPinned);

  function formatRelative(dateStr: string) {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return d.toLocaleDateString();
  }

  function MessageCard({ msg }: { msg: CareTeamMessage }) {
    return (
      <div className={`p-3 rounded-lg border ${msg.isPinned ? "border-amber-200 bg-amber-50" : "border-slate-100 bg-white"}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-800">{msg.authorName}</span>
            <TypeBadge type={msg.messageType} />
            {msg.isPinned && <Pin className="w-3 h-3 text-amber-500 fill-amber-500" />}
            <span className="text-xs text-slate-400">{formatRelative(msg.createdAt)}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0 text-slate-400 hover:text-amber-600"
              onClick={() => pinMutation.mutate({ msgId: msg.id, isPinned: !msg.isPinned })}
              title={msg.isPinned ? "Unpin" : "Pin"}
            >
              <Pin className={`w-3 h-3 ${msg.isPinned ? "fill-amber-500 text-amber-500" : ""}`} />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0 text-slate-400 hover:text-red-600"
              onClick={() => deleteMutation.mutate(msg.id)}
              title="Delete"
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        </div>
        <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{msg.message}</p>
      </div>
    );
  }

  const [certifyMsg, setCertifyMsg] = useState<CareTeamMessage | null>(null);

  function NoteSection({ group, description, typeBadgeColor }: { group: string; description: string; typeBadgeColor: string }) {
    const groupTypes = MESSAGE_TYPES.filter(t => t.group === group).map(t => t.value);
    const sectionMsgs = messages.filter(m => groupTypes.includes(m.messageType));
    const isConsult = group === "Consult Notes";

    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">{group}</h4>
          <span className="text-xs text-slate-400">— {description}</span>
          {sectionMsgs.length > 0 && <span className="text-xs bg-slate-100 text-slate-600 px-1.5 rounded-full">{sectionMsgs.length}</span>}
        </div>
        {sectionMsgs.length === 0 && (
          <p className="text-xs text-slate-400 italic pl-1">No {group.toLowerCase()} yet.</p>
        )}
        {sectionMsgs.map(msg => (
          <div key={msg.id} className={`p-3 rounded-lg border ${msg.isPinned ? "border-amber-200 bg-amber-50" : `border-slate-100 bg-white`}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-slate-800">{msg.authorName}</span>
                <TypeBadge type={msg.messageType} />
                {msg.isPinned && <Pin className="w-3 h-3 text-amber-500 fill-amber-500" />}
                <span className="text-xs text-slate-400">{formatRelative(msg.createdAt)}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isConsult && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 text-xs px-2 gap-1 text-violet-600 hover:text-violet-800 hover:bg-violet-50"
                    onClick={() => setCertifyMsg(msg)}
                    title="Certify & Sign"
                  >
                    <Stamp className="w-3 h-3" />Certify
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0 text-slate-400 hover:text-amber-600"
                  onClick={() => pinMutation.mutate({ msgId: msg.id, isPinned: !msg.isPinned })}
                  title={msg.isPinned ? "Unpin" : "Pin"}
                >
                  <Pin className={`w-3 h-3 ${msg.isPinned ? "fill-amber-500 text-amber-500" : ""}`} />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 w-6 p-0 text-slate-400 hover:text-red-600"
                  onClick={() => deleteMutation.mutate(msg.id)}
                  title="Delete"
                >
                  <X className="w-3 h-3" />
                </Button>
              </div>
            </div>
            <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{msg.message}</p>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6 py-4 max-w-2xl">
      {/* Compose area */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-600" />
            Add Note
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {MESSAGE_TYPES.map(t => (
              <button
                key={t.value}
                onClick={() => setMessageType(t.value)}
                className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                  messageType === t.value
                    ? `${t.color} border-transparent font-semibold`
                    : "border-slate-200 text-slate-500 hover:border-slate-300"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {messageType === "consult_note" && (
            <p className="text-xs text-violet-600 bg-violet-50 rounded px-2 py-1">
              Consult notes will have a <strong>Certify &amp; Sign</strong> option to stamp your name, role, and timestamp.
            </p>
          )}
          <div className="flex gap-2">
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder={
                messageType === "consult_note" ? "Enter consult note from RD, pharmacist, specialist…"
                : messageType === "care_team" ? "Outside provider update or care team note…"
                : messageType === "support_social" ? "Family caregiver note, SDOH context, social support…"
                : "Leave a handoff note, alert, or follow-up for the care team…"
              }
              rows={3}
              className="flex-1 text-sm border border-slate-200 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={e => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && message.trim()) {
                  postMutation.mutate();
                }
              }}
            />
            <Button
              onClick={() => postMutation.mutate()}
              disabled={!message.trim() || postMutation.isPending}
              className="self-end gap-1"
            >
              <Send className="w-4 h-4" />
              Post
            </Button>
          </div>
          <p className="text-xs text-slate-400">Cmd/Ctrl + Enter to post quickly</p>
        </CardContent>
      </Card>

      {isLoading && <div className="text-center py-8 text-slate-400 text-sm">Loading notes…</div>}

      {pinned.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 flex items-center gap-1">
            <Pin className="w-3 h-3" /> Pinned
          </p>
          {pinned.map(msg => (
            <MessageCard key={msg.id} msg={msg} />
          ))}
        </div>
      )}

      {/* Sectioned notes */}
      <div className="space-y-6">
        <NoteSection group="Consult Notes" description="RD, pharmacist, specialist consults" typeBadgeColor="violet" />
        <NoteSection group="Care Team Notes" description="Outside provider updates" typeBadgeColor="blue" />
        <NoteSection group="Support / Social Notes" description="Family, caregivers, SDOH context" typeBadgeColor="green" />
        <NoteSection group="Other" description="Handoffs, alerts, general notes" typeBadgeColor="slate" />
      </div>

      {/* Certify dialog */}
      <Dialog open={!!certifyMsg} onOpenChange={() => setCertifyMsg(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Stamp className="w-4 h-4 text-violet-600" />Certify &amp; Sign Note</DialogTitle></DialogHeader>
          {certifyMsg && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-50 rounded border text-sm text-slate-700 max-h-48 overflow-y-auto whitespace-pre-wrap">
                {certifyMsg.message}
              </div>
              <div className="bg-violet-50 border border-violet-200 rounded p-3">
                <p className="text-xs font-semibold text-violet-700 mb-1">Electronic Signature</p>
                <p className="text-sm text-violet-900 font-medium">{certifyMsg.authorName}</p>
                <p className="text-xs text-violet-600 mt-0.5">Signed: {new Date().toLocaleString()}</p>
                <p className="text-xs text-violet-500 mt-2 italic">
                  By clicking "Sign Note", you certify this consult note is accurate and complete.
                </p>
              </div>
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setCertifyMsg(null)}>Cancel</Button>
                <Button
                  className="bg-violet-600 hover:bg-violet-700 gap-2"
                  onClick={() => {
                    toast({ title: "Note certified and signed", description: `Signed by ${certifyMsg.authorName} at ${new Date().toLocaleString()}` });
                    setCertifyMsg(null);
                  }}
                >
                  <Stamp className="w-4 h-4" />Sign Note
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Health Trends Tab ───────────────────────────────────────────────────────

interface HealthTrendsData {
  bp: { date: string; systolic: number; diastolic: number }[];
  weight: { date: string; value: number }[];
  a1c: { date: string; value: number }[];
  medCount: { date: string; count: number }[];
}

function getBpZoneColor(systolic: number, diastolic: number) {
  if (systolic > 160 || diastolic > 100) return "#ef4444";
  if (systolic >= 140 || diastolic >= 90) return "#f59e0b";
  return "#22c55e";
}

function getA1cZoneColor(value: number) {
  if (value > 9.0) return "#ef4444";
  if (value >= 8.0) return "#f59e0b";
  return "#22c55e";
}

function TrendChartCard({
  title,
  children,
  isEmpty,
  emptyMsg,
}: {
  title: string;
  children: React.ReactNode;
  isEmpty?: boolean;
  emptyMsg?: string;
}) {
  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-2 border-b bg-slate-50/60">
        <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-500" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-4 pb-2">
        {isEmpty ? (
          <div className="h-32 flex items-center justify-center text-slate-400 text-sm italic">
            {emptyMsg ?? "No data recorded yet."}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

function HealthTrendsTab({ id }: { id: string }) {
  const { data, isLoading } = useQuery<HealthTrendsData>({
    queryKey: ["/api/clinical/patients", id, "health-trends"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/health-trends`).then(r => r.json()),
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-400 text-sm">
        Loading health trends…
      </div>
    );
  }

  const bp = data?.bp ?? [];
  const weight = data?.weight ?? [];
  const a1c = data?.a1c ?? [];
  const medCount = data?.medCount ?? [];

  const bpSorted = bp.slice().sort((a, b) => a.date.localeCompare(b.date));
  const weightSorted = weight.slice().sort((a, b) => a.date.localeCompare(b.date));
  const a1cSorted = a1c.slice().sort((a, b) => a.date.localeCompare(b.date));
  const medSorted = medCount.slice().sort((a, b) => a.date.localeCompare(b.date));

  const Legend2 = ({ items }: { items: { color: string; label: string }[] }) => (
    <div className="flex items-center gap-4 mt-2 text-xs text-slate-500">
      {items.map(it => (
        <div key={it.label} className="flex items-center gap-1.5">
          <div className="w-3 h-0.5 rounded" style={{ backgroundColor: it.color }} />
          {it.label}
        </div>
      ))}
    </div>
  );

  const ZoneLegend = () => (
    <div className="flex items-center gap-3 mt-1 text-[11px]">
      <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-green-100 border border-green-300" />Controlled</div>
      <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-yellow-100 border border-yellow-300" />Borderline</div>
      <div className="flex items-center gap-1"><div className="w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-300" />Uncontrolled</div>
    </div>
  );

  return (
    <div className="space-y-6 pt-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-500" />
            Health Trends
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">Time-series view of key clinical metrics</p>
        </div>
      </div>

      {/* Blood Pressure */}
      <TrendChartCard title="Blood Pressure (mmHg)" isEmpty={bpSorted.length === 0} emptyMsg="No BP readings recorded.">
        <ReferenceArea y1={0} y2={90} fill="#dcfce7" fillOpacity={0.4} />
        <ReferenceArea y1={90} y2={100} fill="#fef9c3" fillOpacity={0.5} />
        <ReferenceArea y1={100} y2={200} fill="#fee2e2" fillOpacity={0.3} />
        <ZoneLegend />
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={bpSorted} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ReferenceArea y1={0} y2={90} fill="#dcfce7" fillOpacity={0.4} />
            <ReferenceArea y1={90} y2={100} fill="#fef9c3" fillOpacity={0.5} />
            <ReferenceArea y1={100} y2={200} fill="#fee2e2" fillOpacity={0.3} />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
            <YAxis domain={[60, 200]} tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number, name: string) => [`${v} mmHg`, name]} />
            <Line type="monotone" dataKey="systolic" stroke="#3b82f6" dot={{ r: 3 }} name="Systolic" strokeWidth={2} />
            <Line type="monotone" dataKey="diastolic" stroke="#8b5cf6" dot={{ r: 3 }} name="Diastolic" strokeWidth={2} strokeDasharray="4 2" />
          </LineChart>
        </ResponsiveContainer>
        <Legend2 items={[{ color: "#3b82f6", label: "Systolic" }, { color: "#8b5cf6", label: "Diastolic" }]} />
        <p className="text-[11px] text-slate-400 mt-1">Zones: &lt;140/90 = controlled, 140-160/90-100 = borderline, &gt;160/100 = uncontrolled</p>
      </TrendChartCard>

      {/* A1C */}
      <TrendChartCard title="HbA1C (%)" isEmpty={a1cSorted.length === 0} emptyMsg="No A1C lab values detected. A1C values are parsed from lab conclusions.">
        <ZoneLegend />
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={a1cSorted} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ReferenceArea y1={0} y2={8.0} fill="#dcfce7" fillOpacity={0.4} />
            <ReferenceArea y1={8.0} y2={9.0} fill="#fef9c3" fillOpacity={0.5} />
            <ReferenceArea y1={9.0} y2={20} fill="#fee2e2" fillOpacity={0.3} />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
            <YAxis domain={[4, 14]} tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number) => [`${v}%`, "A1C"]} />
            <Line type="monotone" dataKey="value" stroke="#10b981" dot={(props: any) => {
              const { cx, cy, payload } = props;
              const color = getA1cZoneColor(payload.value);
              return <circle key={`dot-${cx}-${cy}`} cx={cx} cy={cy} r={4} fill={color} stroke="white" strokeWidth={1.5} />;
            }} name="A1C" strokeWidth={2} />
            <ReferenceLine y={8.0} stroke="#f59e0b" strokeDasharray="4 2" label={{ value: "8.0", fontSize: 10, fill: "#f59e0b" }} />
            <ReferenceLine y={9.0} stroke="#ef4444" strokeDasharray="4 2" label={{ value: "9.0", fontSize: 10, fill: "#ef4444" }} />
          </LineChart>
        </ResponsiveContainer>
        <p className="text-[11px] text-slate-400 mt-1">Zones: &lt;8.0 = controlled, 8.0-9.0 = borderline, &gt;9.0 = uncontrolled</p>
      </TrendChartCard>

      {/* Weight */}
      <TrendChartCard title="Weight Over Time" isEmpty={weightSorted.length === 0} emptyMsg="No weight readings recorded.">
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={weightSorted} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number) => [`${v}`, "Weight"]} />
            <Line type="monotone" dataKey="value" stroke="#f59e0b" dot={{ r: 3 }} name="Weight" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </TrendChartCard>

      {/* Medication Count */}
      <TrendChartCard title="Active Medication Count Over Time" isEmpty={medSorted.length === 0} emptyMsg="No medication history available.">
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={medSorted} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
            <Tooltip formatter={(v: number) => [`${v}`, "Active Meds"]} />
            <Line type="stepAfter" dataKey="count" stroke="#6366f1" dot={false} name="Med Count" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </TrendChartCard>
    </div>
  );
}

// ─── COA Status Config ────────────────────────────────────────────────────────

const COA_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  pending_action:    { label: "Pending Action",    color: "bg-red-100 text-red-800 border-red-200" },
  in_progress:       { label: "In Progress",       color: "bg-blue-100 text-blue-800 border-blue-200" },
  resolved:          { label: "Resolved",          color: "bg-green-100 text-green-800 border-green-200" },
  escalated:         { label: "Escalated",         color: "bg-orange-100 text-orange-800 border-orange-200" },
  no_action_needed:  { label: "No Action Needed",  color: "bg-slate-100 text-slate-600 border-slate-200" },
};

const COA_TYPE_LABELS: Record<string, string> = {
  medication_review:    "Medication Review",
  care_gap:             "Care Gap",
  risk_stratification:  "Risk Stratification",
  fall_risk:            "Fall Risk",
  chronic_disease:      "Chronic Disease",
  mental_health:        "Mental Health",
  social_determinants:  "Social Determinants",
  transition_of_care:   "Transition of Care",
  other:                "Other",
};

function COASection({ id }: { id: string }) {
  const { toast } = useToast();
  const patientId = parseInt(id);
  const [expanded, setExpanded] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PatientCoa | null>(null);

  const emptyForm = {
    coaType: "other",
    triggerReason: "",
    findings: "",
    recommendedActions: "",
    outcomeStatus: "pending_action",
    followUpDate: "",
    notes: "",
  };
  const [form, setForm] = useState(emptyForm);

  const { data: coas = [], isLoading } = useQuery<PatientCoa[]>({
    queryKey: ["/api/clinical/patients", id, "coas"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/coas`).then(r => r.json()),
  });

  const createMut = useMutation({
    mutationFn: (body: typeof emptyForm) => apiRequest("POST", `/api/clinical/patients/${id}/coas`, body).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "coas"] });
      toast({ title: "COA created" });
      setDialogOpen(false);
      setForm(emptyForm);
    },
    onError: () => toast({ title: "Failed to create COA", variant: "destructive" }),
  });

  const updateMut = useMutation({
    mutationFn: ({ coaId, body }: { coaId: number; body: Partial<typeof emptyForm> }) =>
      apiRequest("PUT", `/api/clinical/coas/${coaId}`, body).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "coas"] });
      toast({ title: "COA updated" });
      setDialogOpen(false);
      setEditing(null);
      setForm(emptyForm);
    },
    onError: () => toast({ title: "Failed to update COA", variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: (coaId: number) => apiRequest("DELETE", `/api/clinical/coas/${coaId}`).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "coas"] });
      toast({ title: "COA deleted" });
    },
    onError: () => toast({ title: "Failed to delete COA", variant: "destructive" }),
  });

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(coa: PatientCoa) {
    setEditing(coa);
    setForm({
      coaType: coa.coaType,
      triggerReason: coa.triggerReason ?? "",
      findings: coa.findings ?? "",
      recommendedActions: coa.recommendedActions ?? "",
      outcomeStatus: coa.outcomeStatus,
      followUpDate: coa.followUpDate ?? "",
      notes: coa.notes ?? "",
    });
    setDialogOpen(true);
  }

  function handleSubmit() {
    if (editing) {
      updateMut.mutate({ coaId: editing.id, body: form });
    } else {
      createMut.mutate(form);
    }
  }

  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-3 cursor-pointer" onClick={() => setExpanded(e => !e)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-violet-500" />
            Clinical Outcome Analyses
            {coas.length > 0 && <span className="text-xs bg-slate-100 text-slate-600 px-1.5 rounded-full font-normal">{coas.length}</span>}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={e => { e.stopPropagation(); openAdd(); }}>
              <Plus className="w-3 h-3" />Add COA
            </Button>
            {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="pt-0">
          {isLoading && <p className="text-sm text-slate-400 py-4">Loading…</p>}
          {!isLoading && coas.length === 0 && (
            <div className="text-center py-6 text-slate-400 text-sm">
              No clinical outcome analyses recorded yet.
            </div>
          )}
          <div className="space-y-3">
            {coas.map(coa => {
              const cfg = COA_STATUS_CONFIG[coa.outcomeStatus] ?? COA_STATUS_CONFIG.pending_action;
              return (
                <div key={coa.id} className="border border-slate-200 rounded-lg p-3 bg-white">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-sm font-semibold text-slate-800">{COA_TYPE_LABELS[coa.coaType] ?? coa.coaType}</span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cfg.color}`}>{cfg.label}</span>
                        <span className="text-xs text-slate-400">{new Date(coa.createdAt).toLocaleDateString()}</span>
                      </div>
                      {coa.triggerReason && <p className="text-xs text-slate-600 mb-1"><span className="font-medium">Trigger:</span> {coa.triggerReason}</p>}
                      {coa.findings && <p className="text-xs text-slate-600 mb-1"><span className="font-medium">Findings:</span> {coa.findings}</p>}
                      {coa.recommendedActions && <p className="text-xs text-slate-600 mb-1"><span className="font-medium">Actions:</span> {coa.recommendedActions}</p>}
                      {coa.followUpDate && <p className="text-xs text-slate-500">Follow-up: {coa.followUpDate}</p>}
                      {coa.createdByName && <p className="text-xs text-slate-400 mt-1">By {coa.createdByName}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openEdit(coa)}>
                        <Pencil className="w-3.5 h-3.5 text-blue-500" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => { if (confirm("Delete this COA?")) deleteMut.mutate(coa.id); }}>
                        <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      )}

      <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); if (!open) { setEditing(null); setForm(emptyForm); } }}>
        <DialogContent className="sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-violet-500" />
              {editing ? "Edit COA" : "New Clinical Outcome Analysis"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Type</label>
                <Select value={form.coaType} onValueChange={v => setForm(f => ({ ...f, coaType: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {COA_TYPES.map(t => <SelectItem key={t} value={t}>{COA_TYPE_LABELS[t]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Status</label>
                <Select value={form.outcomeStatus} onValueChange={v => setForm(f => ({ ...f, outcomeStatus: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {COA_OUTCOME_STATUSES.map(s => <SelectItem key={s} value={s}>{COA_STATUS_CONFIG[s]?.label ?? s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Trigger Reason</label>
              <Textarea rows={2} value={form.triggerReason} onChange={e => setForm(f => ({ ...f, triggerReason: e.target.value }))} placeholder="What triggered this analysis?" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Findings</label>
              <Textarea rows={2} value={form.findings} onChange={e => setForm(f => ({ ...f, findings: e.target.value }))} placeholder="Clinical findings…" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Recommended Actions</label>
              <Textarea rows={2} value={form.recommendedActions} onChange={e => setForm(f => ({ ...f, recommendedActions: e.target.value }))} placeholder="What actions are recommended?" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Follow-up Date</label>
                <Input type="date" value={form.followUpDate} onChange={e => setForm(f => ({ ...f, followUpDate: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Notes</label>
              <Textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Additional notes…" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              className="bg-violet-600 hover:bg-violet-700 text-white gap-2"
              onClick={handleSubmit}
              disabled={createMut.isPending || updateMut.isPending}
            >
              <Save className="w-4 h-4" />
              {editing ? "Save Changes" : "Create COA"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ─── Needs Tracker Section ────────────────────────────────────────────────────

const NEED_STATUS_CONFIG: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  in_progress: { label: "In Progress", icon: <Clock className="w-4 h-4 text-yellow-500" />, color: "bg-yellow-50 border-yellow-200" },
  fulfilled:   { label: "Fulfilled",   icon: <CheckCircle2 className="w-4 h-4 text-green-500" />, color: "bg-green-50 border-green-200" },
  unfulfilled: { label: "Unfulfilled", icon: <XCircle className="w-4 h-4 text-red-500" />, color: "bg-red-50 border-red-200" },
  closed:      { label: "Closed",      icon: <MinusCircle className="w-4 h-4 text-slate-400" />, color: "bg-slate-50 border-slate-200" },
};

const NEED_TYPE_LABELS: Record<string, string> = {
  housing: "Housing", food: "Food", transportation: "Transportation",
  medication_access: "Medication Access", mental_health: "Mental Health",
  social_support: "Social Support", financial: "Financial",
  education: "Education", employment: "Employment", legal: "Legal", other: "Other",
};

function NeedsTrackerSection({ id }: { id: string }) {
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PatientNeed | null>(null);
  const [closureNoteRequired, setClosureNoteRequired] = useState(false);

  const emptyForm = {
    needType: "other",
    description: "",
    status: "in_progress",
    assignedToName: "",
    closureNote: "",
  };
  const [form, setForm] = useState(emptyForm);

  const { data: needs = [], isLoading } = useQuery<PatientNeed[]>({
    queryKey: ["/api/clinical/patients", id, "needs"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/needs`).then(r => r.json()),
  });

  const createMut = useMutation({
    mutationFn: (body: typeof emptyForm) => apiRequest("POST", `/api/clinical/patients/${id}/needs`, body).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "needs"] });
      toast({ title: "Need logged" });
      setDialogOpen(false);
      setForm(emptyForm);
    },
    onError: () => toast({ title: "Failed to log need", variant: "destructive" }),
  });

  const updateMut = useMutation({
    mutationFn: ({ needId, body }: { needId: number; body: Partial<typeof emptyForm> }) =>
      apiRequest("PUT", `/api/clinical/needs/${needId}`, body).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "needs"] });
      toast({ title: "Need updated" });
      setDialogOpen(false);
      setEditing(null);
      setForm(emptyForm);
      setClosureNoteRequired(false);
    },
    onError: () => toast({ title: "Failed to update need", variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: (needId: number) => apiRequest("DELETE", `/api/clinical/needs/${needId}`).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "needs"] });
      toast({ title: "Need removed" });
    },
    onError: () => toast({ title: "Failed to remove need", variant: "destructive" }),
  });

  function openAdd() {
    setEditing(null);
    setForm(emptyForm);
    setClosureNoteRequired(false);
    setDialogOpen(true);
  }

  function openEdit(need: PatientNeed) {
    setEditing(need);
    setForm({
      needType: need.needType,
      description: need.description,
      status: need.status,
      assignedToName: need.assignedToName ?? "",
      closureNote: need.closureNote ?? "",
    });
    setClosureNoteRequired(need.status === "unfulfilled" || need.status === "closed");
    setDialogOpen(true);
  }

  function handleSubmit() {
    const isClosing = form.status === "unfulfilled" || form.status === "closed";
    if (isClosing && !form.closureNote.trim()) {
      toast({ title: "A closure note is required when closing a need as unfulfilled or closed.", variant: "destructive" });
      return;
    }
    if (editing) {
      updateMut.mutate({ needId: editing.id, body: form });
    } else {
      createMut.mutate(form);
    }
  }

  const inProgress = needs.filter(n => n.status === "in_progress");
  const fulfilled = needs.filter(n => n.status === "fulfilled");
  const unfulfilled = needs.filter(n => n.status === "unfulfilled" || n.status === "closed");

  return (
    <Card className="border shadow-sm">
      <CardHeader className="pb-3 cursor-pointer" onClick={() => setExpanded(e => !e)}>
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <ListTodo className="w-4 h-4 text-teal-500" />
            Patient Needs
            {needs.length > 0 && <span className="text-xs bg-slate-100 text-slate-600 px-1.5 rounded-full font-normal">{needs.length}</span>}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={e => { e.stopPropagation(); openAdd(); }}>
              <Plus className="w-3 h-3" />Log Need
            </Button>
            {expanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="pt-0">
          {isLoading && <p className="text-sm text-slate-400 py-4">Loading…</p>}
          {!isLoading && needs.length === 0 && (
            <div className="text-center py-6 text-slate-400 text-sm">No patient needs recorded yet.</div>
          )}
          {!isLoading && needs.length > 0 && (
            <div className="space-y-2">
              {needs.map(need => {
                const cfg = NEED_STATUS_CONFIG[need.status] ?? NEED_STATUS_CONFIG.in_progress;
                return (
                  <div key={need.id} className={`border rounded-lg p-3 flex items-start gap-3 ${cfg.color}`}>
                    <div className="mt-0.5 shrink-0">{cfg.icon}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="text-sm font-semibold text-slate-800">{NEED_TYPE_LABELS[need.needType] ?? need.needType}</span>
                        <span className="text-xs text-slate-500">{cfg.label}</span>
                        <span className="text-xs text-slate-400">{new Date(need.createdAt).toLocaleDateString()}</span>
                      </div>
                      <p className="text-xs text-slate-700 mb-0.5">{need.description}</p>
                      {need.assignedToName && <p className="text-xs text-slate-500">Assigned: {need.assignedToName}</p>}
                      {need.closureNote && <p className="text-xs text-slate-500 italic mt-0.5">Note: {need.closureNote}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openEdit(need)}>
                        <Pencil className="w-3.5 h-3.5 text-blue-500" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => { if (confirm("Remove this need?")) deleteMut.mutate(need.id); }}>
                        <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      )}

      <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); if (!open) { setEditing(null); setForm(emptyForm); setClosureNoteRequired(false); } }}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ListTodo className="w-4 h-4 text-teal-500" />
              {editing ? "Edit Patient Need" : "Log New Need"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Need Type</label>
                <Select value={form.needType} onValueChange={v => setForm(f => ({ ...f, needType: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PATIENT_NEED_TYPES.map(t => <SelectItem key={t} value={t}>{NEED_TYPE_LABELS[t]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Status</label>
                <Select value={form.status} onValueChange={v => {
                  setForm(f => ({ ...f, status: v }));
                  setClosureNoteRequired(v === "unfulfilled" || v === "closed");
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PATIENT_NEED_STATUSES.map(s => <SelectItem key={s} value={s}>{NEED_STATUS_CONFIG[s]?.label ?? s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Description *</label>
              <Textarea rows={2} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Describe the patient need…" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Assigned To</label>
              <Input value={form.assignedToName} onChange={e => setForm(f => ({ ...f, assignedToName: e.target.value }))} placeholder="Care manager, specialist…" />
            </div>
            {closureNoteRequired && (
              <div className="space-y-1">
                <label className="text-xs font-semibold text-red-600">Closure Note * (required when unfulfilled/closed)</label>
                <Textarea rows={2} value={form.closureNote} onChange={e => setForm(f => ({ ...f, closureNote: e.target.value }))} placeholder="Explain why this need is being closed…" />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              className="bg-teal-600 hover:bg-teal-700 text-white gap-2"
              onClick={handleSubmit}
              disabled={createMut.isPending || updateMut.isPending}
            >
              <Save className="w-4 h-4" />
              {editing ? "Save Changes" : "Log Need"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ─── SMART Goals Tab ─────────────────────────────────────────────────────────

const SMART_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  active:      { label: "Active",      color: "bg-green-100 text-green-800 border-green-200" },
  in_progress: { label: "In Progress", color: "bg-blue-100 text-blue-800 border-blue-200" },
  met:         { label: "Met",         color: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  on_hold:     { label: "On Hold",     color: "bg-slate-100 text-slate-600 border-slate-200" },
};

const SMART_PROGRAMS = ["CCM", "BHI", "RPM", "TCM", "APCM", "Other"];

const emptyGoalForm = {
  title: "", specific: "", measurable: "", measurableTarget: "",
  achievable: "", relevant: "", dueDate: "", status: "active",
  linkedCondition: "", linkedProgram: "", notes: "",
};

type GoalFormState = typeof emptyGoalForm;

function criteriaFilled(g: SmartGoal) {
  return [g.specific, g.measurable, g.achievable, g.relevant, g.dueDate].filter(Boolean).length;
}

function SmartGoalsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SmartGoal | null>(null);
  const [form, setForm] = useState<GoalFormState>(emptyGoalForm);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const { data: goals = [], isLoading } = useQuery<SmartGoal[]>({
    queryKey: ["/api/clinical/patients", id, "smart-goals"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/smart-goals`).then(r => r.json()),
  });

  const createMutation = useMutation({
    mutationFn: (body: GoalFormState) =>
      apiRequest("POST", `/api/clinical/patients/${id}/smart-goals`, body).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "smart-goals"] });
      toast({ title: "SMART goal created" });
      setDialogOpen(false);
      setForm(emptyGoalForm);
    },
    onError: () => toast({ title: "Failed to create goal", variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ goalId, body }: { goalId: number; body: Partial<GoalFormState> }) =>
      apiRequest("PUT", `/api/clinical/smart-goals/${goalId}`, body).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "smart-goals"] });
      toast({ title: "Goal updated" });
      setDialogOpen(false);
      setEditing(null);
      setForm(emptyGoalForm);
    },
    onError: () => toast({ title: "Failed to update goal", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (goalId: number) =>
      apiRequest("DELETE", `/api/clinical/smart-goals/${goalId}`).then(r => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "smart-goals"] });
      toast({ title: "Goal deleted" });
    },
    onError: () => toast({ title: "Failed to delete goal", variant: "destructive" }),
  });

  function openAdd() {
    setEditing(null);
    setForm(emptyGoalForm);
    setDialogOpen(true);
  }

  function openEdit(g: SmartGoal) {
    setEditing(g);
    setForm({
      title: g.title, specific: g.specific ?? "", measurable: g.measurable ?? "",
      measurableTarget: g.measurableTarget ?? "", achievable: g.achievable ?? "",
      relevant: g.relevant ?? "", dueDate: g.dueDate ?? "", status: g.status,
      linkedCondition: g.linkedCondition ?? "", linkedProgram: g.linkedProgram ?? "",
      notes: g.notes ?? "",
    });
    setDialogOpen(true);
  }

  function handleSubmit() {
    if (!form.title.trim()) {
      toast({ title: "Goal title is required", variant: "destructive" });
      return;
    }
    if (editing) {
      updateMutation.mutate({ goalId: editing.id, body: form });
    } else {
      createMutation.mutate(form);
    }
  }

  function toggleExpand(goalId: number) {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(goalId) ? next.delete(goalId) : next.add(goalId);
      return next;
    });
  }

  const statusCounts = Object.fromEntries(
    Object.keys(SMART_STATUS_CONFIG).map(s => [s, goals.filter(g => g.status === s).length])
  );

  return (
    <div className="space-y-6 pt-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Target className="w-5 h-5 text-amber-500" />
            SMART Goals
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Specific, Measurable, Achievable, Relevant, Time-bound care goals
          </p>
        </div>
        <Button onClick={openAdd} className="gap-2 bg-amber-500 hover:bg-amber-600 text-white">
          <Plus className="w-4 h-4" />Add Goal
        </Button>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-4 gap-3">
        {Object.entries(SMART_STATUS_CONFIG).map(([key, cfg]) => (
          <div key={key} className="bg-white rounded-lg border border-slate-200 p-3 text-center">
            <p className="text-2xl font-bold text-slate-900">{statusCounts[key] ?? 0}</p>
            <p className="text-xs text-slate-500 mt-0.5">{cfg.label}</p>
          </div>
        ))}
      </div>

      {/* Goals list */}
      {isLoading && <div className="text-center py-10 text-slate-400 text-sm">Loading goals…</div>}

      {!isLoading && goals.length === 0 && (
        <div className="text-center py-16 bg-slate-50 rounded-xl border border-dashed border-slate-300">
          <Target className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-600">No SMART goals yet</p>
          <p className="text-xs text-slate-400 mt-1">Create the first goal for this patient</p>
          <Button variant="outline" size="sm" className="mt-4 gap-2" onClick={openAdd}>
            <Plus className="w-3.5 h-3.5" />Add First Goal
          </Button>
        </div>
      )}

      <div className="space-y-3">
        {goals.map(goal => {
          const cfg = SMART_STATUS_CONFIG[goal.status] ?? SMART_STATUS_CONFIG.active;
          const filled = criteriaFilled(goal);
          const pct = Math.round((filled / 5) * 100);
          const isOpen = expanded.has(goal.id);

          return (
            <div key={goal.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {/* Goal header */}
              <div
                className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors"
                onClick={() => toggleExpand(goal.id)}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm text-slate-900">{goal.title}</span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cfg.color}`}>
                      {cfg.label}
                    </span>
                    {goal.linkedProgram && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200 font-medium">
                        {goal.linkedProgram}
                      </span>
                    )}
                    {goal.linkedCondition && (
                      <span className="text-xs text-slate-400">{goal.linkedCondition}</span>
                    )}
                  </div>
                  {/* Progress bar */}
                  <div className="flex items-center gap-2 mt-1.5">
                    <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden max-w-[120px]">
                      <div
                        className={`h-full rounded-full transition-all ${pct === 100 ? "bg-emerald-500" : pct >= 60 ? "bg-amber-400" : "bg-slate-300"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400">{filled}/5 criteria</span>
                    {goal.dueDate && (
                      <span className="flex items-center gap-0.5 text-[10px] text-slate-400">
                        <Calendar className="w-3 h-3" />{goal.dueDate}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    size="sm" variant="ghost"
                    className="h-7 w-7 p-0 text-slate-400 hover:text-amber-600"
                    onClick={e => { e.stopPropagation(); openEdit(goal); }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm" variant="ghost"
                    className="h-7 w-7 p-0 text-slate-400 hover:text-red-500"
                    onClick={e => { e.stopPropagation(); if (confirm("Delete this goal?")) deleteMutation.mutate(goal.id); }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                  {isOpen ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                </div>
              </div>

              {/* Expanded SMART criteria */}
              {isOpen && (
                <div className="border-t border-slate-100 px-4 py-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/60">
                  {[
                    { key: "specific",   label: "S — Specific",    value: goal.specific,   desc: "What exactly will the patient do?" },
                    { key: "measurable", label: "M — Measurable",  value: goal.measurable, desc: goal.measurableTarget ? `Target: ${goal.measurableTarget}` : "How will progress be tracked?" },
                    { key: "achievable", label: "A — Achievable",  value: goal.achievable, desc: "Why is this realistic?" },
                    { key: "relevant",   label: "R — Relevant",    value: goal.relevant,   desc: "How does this relate to their care?" },
                    { key: "dueDate",    label: "T — Time-bound",  value: goal.dueDate,    desc: "Target completion date" },
                  ].map(({ key, label, value, desc }) => (
                    <div key={key} className="space-y-0.5">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
                      {value ? (
                        <p className="text-sm text-slate-800">{value}</p>
                      ) : (
                        <p className="text-xs text-slate-400 italic">{desc}</p>
                      )}
                    </div>
                  ))}
                  {goal.notes && (
                    <div className="md:col-span-2 space-y-0.5 border-t border-slate-200 pt-3 mt-1">
                      <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Notes</p>
                      <p className="text-sm text-slate-700 whitespace-pre-wrap">{goal.notes}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={open => { setDialogOpen(open); if (!open) { setEditing(null); setForm(emptyGoalForm); } }}>
        <DialogContent className="sm:max-w-[620px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Target className="w-4 h-4 text-amber-500" />
              {editing ? "Edit SMART Goal" : "New SMART Goal"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Title + Status */}
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <label className="text-xs font-semibold text-slate-600">Goal Title *</label>
                <Input
                  placeholder="e.g. Walk 30 minutes 3x/week"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Status</label>
                <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(SMART_STATUS_CONFIG).map(([k, v]) => (
                      <SelectItem key={k} value={k}>{v.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Linked program + condition */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Linked Program</label>
                <Select value={form.linkedProgram || "__none__"} onValueChange={v => setForm(f => ({ ...f, linkedProgram: v === "__none__" ? "" : v }))}>
                  <SelectTrigger><SelectValue placeholder="Select program" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {SMART_PROGRAMS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-600">Linked Condition</label>
                <Input
                  placeholder="e.g. Type 2 Diabetes"
                  value={form.linkedCondition}
                  onChange={e => setForm(f => ({ ...f, linkedCondition: e.target.value }))}
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-600">SMART Criteria</p>

              {/* S — Specific */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  <span className="text-amber-500 font-bold">S</span> — Specific
                  <span className="text-slate-400 font-normal ml-1">What exactly will the patient do?</span>
                </label>
                <Textarea
                  rows={2}
                  placeholder="Describe the goal in specific, concrete terms…"
                  value={form.specific}
                  onChange={e => setForm(f => ({ ...f, specific: e.target.value }))}
                />
              </div>

              {/* M — Measurable */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  <span className="text-amber-500 font-bold">M</span> — Measurable
                  <span className="text-slate-400 font-normal ml-1">How will progress be tracked?</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <Textarea
                    rows={2}
                    placeholder="e.g. Blood glucose readings, weight logs…"
                    value={form.measurable}
                    onChange={e => setForm(f => ({ ...f, measurable: e.target.value }))}
                  />
                  <Input
                    placeholder="Target value (e.g. A1C < 7.0)"
                    value={form.measurableTarget}
                    onChange={e => setForm(f => ({ ...f, measurableTarget: e.target.value }))}
                    className="h-auto"
                  />
                </div>
              </div>

              {/* A — Achievable */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  <span className="text-amber-500 font-bold">A</span> — Achievable
                  <span className="text-slate-400 font-normal ml-1">Why is this realistic for this patient?</span>
                </label>
                <Textarea
                  rows={2}
                  placeholder="Consider patient's current abilities, resources, support…"
                  value={form.achievable}
                  onChange={e => setForm(f => ({ ...f, achievable: e.target.value }))}
                />
              </div>

              {/* R — Relevant */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  <span className="text-amber-500 font-bold">R</span> — Relevant
                  <span className="text-slate-400 font-normal ml-1">How does this connect to their diagnosis or program?</span>
                </label>
                <Textarea
                  rows={2}
                  placeholder="Link to clinical goals, program requirements, patient priorities…"
                  value={form.relevant}
                  onChange={e => setForm(f => ({ ...f, relevant: e.target.value }))}
                />
              </div>

              {/* T — Time-bound */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">
                  <span className="text-amber-500 font-bold">T</span> — Time-bound
                  <span className="text-slate-400 font-normal ml-1">Target date</span>
                </label>
                <Input
                  type="date"
                  value={form.dueDate}
                  onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))}
                  className="max-w-[200px]"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600">Additional Notes</label>
              <Textarea
                rows={2}
                placeholder="Barriers, interventions, care team context…"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button
              className="bg-amber-500 hover:bg-amber-600 text-white gap-2"
              onClick={handleSubmit}
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              <Save className="w-4 h-4" />
              {editing ? "Save Changes" : "Create Goal"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}