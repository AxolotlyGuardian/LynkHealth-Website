import { useState, useEffect } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import { Search, Plus, ChevronLeft, ChevronRight, User, UserCheck, UserX, Phone, Clock, UserMinus, Star, ClipboardList, Wand2, ThumbsDown, HelpCircle, Ban, PhoneMissed, Activity } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Patient } from "@shared/schema";
import { insertPatientSchema } from "@shared/schema";

const createPatientSchema = insertPatientSchema.pick({
  firstName: true,
  lastName: true,
  dateOfBirth: true,
  gender: true,
  email: true,
  phone: true,
  practiceId: true,
});

type CreatePatientForm = z.infer<typeof createPatientSchema>;

const PATIENT_STATUSES = [
  { value: "all", label: "All Patients", icon: User },
  { value: "active", label: "Active", icon: UserCheck },
  { value: "not_enrolled", label: "Not Enrolled", icon: Star },
  { value: "inactive", label: "Patient Hold", icon: Clock },
  { value: "unenrolled", label: "Inactive", icon: UserMinus },
];

const OUTREACH_STATUSES = [
  { value: "eligible", label: "Eligible", color: "blue" },
  { value: "considering", label: "Considering", color: "violet" },
  { value: "declined", label: "Declined", color: "red" },
  { value: "revoked", label: "Revoked", color: "orange" },
  { value: "failed_contact", label: "Failed Contact", color: "slate" },
];

const HOLD_REASONS = [
  { value: "home_health", label: "Home Health" },
  { value: "facility_admission", label: "Facility Admission" },
  { value: "temporary_pause_clinic", label: "Temporary Pause – Clinic" },
  { value: "temporary_pause_patient", label: "Temporary Pause – Patient" },
  { value: "insurance_verification", label: "Insurance Verification/Conflict" },
];

const INACTIVE_REASONS = [
  { value: "financial_concerns", label: "Financial Concerns" },
  { value: "not_interested", label: "No Longer Interested" },
  { value: "graduated", label: "Graduated" },
  { value: "enrolled_elsewhere", label: "Enrolled Elsewhere" },
  { value: "insurance_change", label: "Insurance Change" },
  { value: "poor_engagement", label: "Poor Patient Engagement" },
  { value: "deceased", label: "Deceased" },
  { value: "contract_terminated", label: "Clinic Contract Terminated" },
];

function getStatusBadge(status: string | null, unenrolledReason?: string | null, holdReason?: string | null) {
  switch (status) {
    case "active":
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-200">Active</Badge>;
    case "prn":
      return <Badge className="bg-teal-100 text-teal-800 hover:bg-teal-200">PRN</Badge>;
    case "eligible":
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-200">Eligible</Badge>;
    case "considering":
      return <Badge className="bg-violet-100 text-violet-800 hover:bg-violet-200">Considering</Badge>;
    case "declined":
      return <Badge className="bg-red-100 text-red-800 hover:bg-red-200">Declined</Badge>;
    case "revoked":
      return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-200">Revoked</Badge>;
    case "failed_contact":
      return <Badge className="bg-slate-100 text-slate-700 hover:bg-slate-200">Failed Contact</Badge>;
    case "inactive": {
      const holdLabel = HOLD_REASONS.find(r => r.value === holdReason)?.label;
      return (
        <div className="flex flex-col gap-0.5">
          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-200">Patient Hold</Badge>
          {holdLabel && <span className="text-xs text-slate-500">{holdLabel}</span>}
        </div>
      );
    }
    case "unenrolled": {
      const reasonLabel = INACTIVE_REASONS.find(r => r.value === unenrolledReason)?.label || unenrolledReason;
      return (
        <div className="flex flex-col gap-0.5">
          <Badge className="bg-red-100 text-red-800 hover:bg-red-200">Inactive</Badge>
          {reasonLabel && <span className="text-xs text-slate-500">{reasonLabel}</span>}
        </div>
      );
    }
    default:
      return <Badge variant="secondary">{status || "N/A"}</Badge>;
  }
}

function getRiskBadge(riskLevel: string | null) {
  switch (riskLevel) {
    case "high":
      return <Badge variant="destructive">High</Badge>;
    case "medium":
      return <Badge className="bg-yellow-500 hover:bg-yellow-600 text-white">Medium</Badge>;
    case "low":
      return <Badge className="bg-green-500 hover:bg-green-600 text-white">Low</Badge>;
    default:
      return <Badge variant="secondary">{riskLevel || "N/A"}</Badge>;
  }
}

function getConsentBadge(consentStatus: string | null) {
  switch (consentStatus) {
    case "obtained":
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-200">Obtained</Badge>;
    case "pending":
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-200">Pending</Badge>;
    case "declined":
      return <Badge className="bg-red-100 text-red-800 hover:bg-red-200">Declined</Badge>;
    default:
      return <Badge variant="secondary">{consentStatus || "N/A"}</Badge>;
  }
}

export default function PatientsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [outreachFilter, setOutreachFilter] = useState<string | null>(null);
  const [unenrolledReasonFilter, setUnenrolledReasonFilter] = useState<string | null>(null);
  const [holdReasonFilter, setHoldReasonFilter] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<number>>(new Set());
  const [bulkProgram, setBulkProgram] = useState("CCM");
  const [newStatus, setNewStatus] = useState("");
  const [unenrolledReason, setUnenrolledReason] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [autoAssignOpen, setAutoAssignOpen] = useState(false);
  const [autoAssignPreview, setAutoAssignPreview] = useState<{ home_health: number; facility_admission: number; total: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const { toast } = useToast();

  const loadAutoAssignPreview = async () => {
    setPreviewLoading(true);
    try {
      const res = await adminFetch("/api/clinical/patients/auto-assign-hold-preview");
      const data = await res.json();
      setAutoAssignPreview(data);
      setAutoAssignOpen(true);
    } catch {
      toast({ title: "Error", description: "Failed to load preview.", variant: "destructive" });
    } finally {
      setPreviewLoading(false);
    }
  };

  const autoAssignMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch("/api/clinical/patients/auto-assign-hold", { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients"] });
      setAutoAssignOpen(false);
      setAutoAssignPreview(null);
      toast({ title: "Hold reasons assigned", description: `${data.total} patients updated: ${data.home_health_hold} Home Health, ${data.poor_engagement_hold} Poor Engagement, ${data.general_hold} General.` });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading } = useQuery({
    queryKey: ['/api/clinical/patients', page, search, statusFilter, outreachFilter, unenrolledReasonFilter, holdReasonFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (search) params.set('search', search);
      if (statusFilter && statusFilter !== "all") {
        if (statusFilter === "not_enrolled") {
          params.set('status', outreachFilter || 'not_enrolled');
        } else {
          params.set('status', statusFilter);
        }
      }
      if (unenrolledReasonFilter) params.set('unenrolledReason', unenrolledReasonFilter);
      if (holdReasonFilter) params.set('holdReason', holdReasonFilter);
      const res = await adminFetch(`/api/clinical/patients?${params}`);
      return res.json() as Promise<{ patients: Patient[], total: number, statusCounts: Record<string, number> }>;
    }
  });

  const form = useForm<CreatePatientForm>({
    resolver: zodResolver(createPatientSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      dateOfBirth: "",
      gender: "",
      email: "",
      phone: "",
      practiceId: 1,
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: CreatePatientForm) => {
      const res = await adminFetch('/api/clinical/patients', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patient-status-counts'] });
      toast({ title: "Patient created", description: "New patient has been added successfully." });
      setDialogOpen(false);
      form.reset();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ patientId, status, unenrolledReason, holdReason }: {
      patientId: number; status: string; unenrolledReason?: string; holdReason?: string;
    }) => {
      const res = await adminFetch(`/api/clinical/patients/${patientId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, unenrolledReason, holdReason }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patient-status-counts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/dashboard/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/worklists'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/analytics/panel'] });
      toast({ title: "Status updated", description: "Patient status has been changed." });
      setStatusDialogOpen(false);
      setSelectedPatient(null);
      setNewStatus("");
      setUnenrolledReason("");
      setHoldReason("");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const bulkEnrollMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch('/api/clinical/enrollments/bulk', {
        method: 'POST',
        body: JSON.stringify({ patientIds: Array.from(bulkSelected), programType: bulkProgram, practiceId: 1 }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (data: { enrolled: number; totalRequested: number }) => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/dashboard/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/worklists'] });
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/analytics/panel'] });
      toast({ title: "Bulk enrollment complete", description: `${data.enrolled} of ${data.totalRequested} patients enrolled in ${bulkProgram}` });
      setBulkOpen(false);
      setBulkSelected(new Set());
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const onSubmit = (values: CreatePatientForm) => {
    createMutation.mutate(values);
  };

  const handleStatusChange = () => {
    if (!selectedPatient || !newStatus) return;
    statusMutation.mutate({
      patientId: selectedPatient.id,
      status: newStatus,
      unenrolledReason: newStatus === "unenrolled" ? unenrolledReason : undefined,
      holdReason: newStatus === "inactive" ? holdReason : undefined,
    });
  };

  const patients = data?.patients || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 25);
  const statusCounts = data?.statusCounts || {};
  const allCount = Object.values(statusCounts).reduce((a: number, b: number) => a + b, 0);
  const NOT_ENROLLED_STATUSES_VALUES = ["eligible", "declined", "considering", "revoked", "failed_contact"];
  const notEnrolledCount = NOT_ENROLLED_STATUSES_VALUES.reduce((sum, s) => sum + (statusCounts[s] || 0), 0);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Patients</h1>
          <p className="text-sm text-slate-500 mt-1">{total} patients shown</p>
        </div>
        <div className="flex gap-2">
          {bulkSelected.size > 0 && (
            <Button variant="outline" className="gap-2" onClick={() => setBulkOpen(true)}>
              <ClipboardList className="w-4 h-4" />
              Bulk Enroll ({bulkSelected.size})
            </Button>
          )}
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="w-4 h-4" />
              Add Patient
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>Create New Patient</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>First Name *</FormLabel>
                        <FormControl>
                          <Input placeholder="John" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="lastName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Last Name *</FormLabel>
                        <FormControl>
                          <Input placeholder="Doe" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="dateOfBirth"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Date of Birth</FormLabel>
                      <FormControl>
                        <Input type="date" {...field} value={field.value || ""} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="gender"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Gender</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value || ""}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select gender" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="Male">Male</SelectItem>
                          <SelectItem value="Female">Female</SelectItem>
                          <SelectItem value="Other">Other</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input type="email" placeholder="john@example.com" {...field} value={field.value || ""} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone</FormLabel>
                        <FormControl>
                          <Input placeholder="(555) 123-4567" {...field} value={field.value || ""} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="practiceId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Practice ID *</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          {...field}
                          onChange={(e) => field.onChange(parseInt(e.target.value) || 1)}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <div className="flex justify-end gap-3 pt-2">
                  <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={createMutation.isPending}>
                    {createMutation.isPending ? "Creating..." : "Create Patient"}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      <Tabs value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setOutreachFilter(null); setUnenrolledReasonFilter(null); setHoldReasonFilter(null); setPage(1); }}>
        <TabsList className="grid w-full grid-cols-5">
          {PATIENT_STATUSES.map(({ value, label, icon: Icon }) => (
            <TabsTrigger key={value} value={value} className="gap-2">
              <Icon className="w-4 h-4" />
              {label}
              <span className="ml-1 text-xs bg-slate-200 px-1.5 py-0.5 rounded-full">
                {value === "all" ? allCount : value === "not_enrolled" ? notEnrolledCount : (statusCounts[value] || 0)}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {statusFilter === "not_enrolled" && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">Outreach Status</p>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant={outreachFilter === null ? "default" : "outline"}
              size="sm"
              onClick={() => { setOutreachFilter(null); setPage(1); }}
            >
              All Not Enrolled
              <span className="ml-1.5 text-xs opacity-70">({notEnrolledCount})</span>
            </Button>
            {OUTREACH_STATUSES.map(r => (
              <Button
                key={r.value}
                variant={outreachFilter === r.value ? "default" : "outline"}
                size="sm"
                onClick={() => { setOutreachFilter(r.value); setPage(1); }}
              >
                {r.label}
                <span className="ml-1.5 text-xs opacity-70">({statusCounts[r.value] || 0})</span>
              </Button>
            ))}
          </div>
        </div>
      )}

      {statusFilter === "inactive" && (
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex gap-2 flex-wrap">
            <Button
              variant={holdReasonFilter === null ? "default" : "outline"}
              size="sm"
              onClick={() => { setHoldReasonFilter(null); setPage(1); }}
            >
              All Hold Reasons
            </Button>
            {HOLD_REASONS.map(r => (
              <Button
                key={r.value}
                variant={holdReasonFilter === r.value ? "default" : "outline"}
                size="sm"
                onClick={() => { setHoldReasonFilter(r.value); setPage(1); }}
              >
                {r.label}
              </Button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-2 text-violet-700 border-violet-200 hover:bg-violet-50"
            onClick={loadAutoAssignPreview}
            disabled={previewLoading}
          >
            <Wand2 className="w-3.5 h-3.5" />
            {previewLoading ? "Analyzing…" : "Auto-Assign Hold Reasons"}
          </Button>
        </div>
      )}

      {statusFilter === "unenrolled" && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">Reason for Inactivation</p>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant={unenrolledReasonFilter === null ? "default" : "outline"}
              size="sm"
              onClick={() => { setUnenrolledReasonFilter(null); setPage(1); }}
            >
              All Reasons
            </Button>
            {INACTIVE_REASONS.map(r => (
              <Button
                key={r.value}
                variant={unenrolledReasonFilter === r.value ? "default" : "outline"}
                size="sm"
                onClick={() => { setUnenrolledReasonFilter(r.value); setPage(1); }}
              >
                {r.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      <Card>
        <CardHeader className="pb-4">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              placeholder="Search patients by name, MRN..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-10"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            </div>
          ) : patients.length === 0 ? (
            <div className="text-center py-16 text-slate-500">
              <User className="w-12 h-12 mx-auto mb-3 text-slate-300" />
              <p className="text-lg font-medium">No patients found</p>
              <p className="text-sm mt-1">
                {search ? "Try adjusting your search term" : "Add your first patient to get started"}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"><input type="checkbox" className="rounded" aria-label="Select all" checked={patients.length > 0 && patients.every(p => bulkSelected.has(p.id))} onChange={(e) => { const next = new Set(bulkSelected); if (e.target.checked) patients.forEach(p => next.add(p.id)); else patients.forEach(p => next.delete(p.id)); setBulkSelected(next); }} /></TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>MRN</TableHead>
                    <TableHead>DOB</TableHead>
                    <TableHead>Gender</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Risk Level</TableHead>
                    <TableHead>Consent</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {patients.map((patient) => (
                    <TableRow key={patient.id} className="cursor-pointer hover:bg-slate-50">
                      <TableCell><input type="checkbox" className="rounded" aria-label={`Select ${patient.firstName} ${patient.lastName}`} checked={bulkSelected.has(patient.id)} onChange={(e) => { const next = new Set(bulkSelected); if (e.target.checked) next.add(patient.id); else next.delete(patient.id); setBulkSelected(next); }} /></TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Link href={`/clinical/patients/${patient.id}`}>
                            <span className="text-blue-600 hover:text-blue-800 font-medium">
                              {patient.lastName}, {patient.firstName}
                            </span>
                          </Link>
                          {patient.ehrSource === "athenaone" && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-100 text-purple-700 border border-purple-200">
                              AthenaOne
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-sm">{patient.mrn || "—"}</TableCell>
                      <TableCell>{patient.dateOfBirth || "—"}</TableCell>
                      <TableCell>{patient.gender || "—"}</TableCell>
                      <TableCell>{patient.phone || "—"}</TableCell>
                      <TableCell>
                        {getStatusBadge(patient.status, patient.unenrolledReason, patient.holdReason)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          {getRiskBadge(patient.riskLevel)}
                          {patient.riskScore != null && (
                            <span className="text-[10px] font-mono text-slate-400">{patient.riskScore}/10</span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{getConsentBadge(patient.consentStatus)}</TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPatient(patient);
                            setNewStatus(patient.status || "active");
                            setUnenrolledReason(patient.unenrolledReason || "");
                            setStatusDialogOpen(true);
                          }}
                        >
                          Change Status
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-6 py-4 border-t">
              <p className="text-sm text-slate-500">
                Page {page} of {totalPages} ({total} patients)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                >
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                >
                  Next
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={statusDialogOpen} onOpenChange={setStatusDialogOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>
              Change Status: {selectedPatient?.firstName} {selectedPatient?.lastName}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">New Status</label>
              <Select value={newStatus} onValueChange={(v) => { setNewStatus(v); setHoldReason(""); setUnenrolledReason(""); }}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Active</div>
                  <SelectItem value="active">Active – Standard</SelectItem>
                  <SelectItem value="prn">Active – PRN (Low Engagement)</SelectItem>
                  <SelectItem value="inactive">Patient Hold (Temporary)</SelectItem>
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-1">Not Enrolled / Outreach</div>
                  <SelectItem value="eligible">Eligible (Final Eligibility List)</SelectItem>
                  <SelectItem value="considering">Considering (Thinking About It)</SelectItem>
                  <SelectItem value="declined">Declined (Refused Services)</SelectItem>
                  <SelectItem value="revoked">Revoked (Disqualified During Outreach)</SelectItem>
                  <SelectItem value="failed_contact">Failed Contact (Unable to Reach)</SelectItem>
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider mt-1">Inactive</div>
                  <SelectItem value="unenrolled">Inactive (Previously Active)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {(newStatus === "eligible" || newStatus === "considering" || newStatus === "declined" || newStatus === "revoked" || newStatus === "failed_contact") && (
              <p className="text-xs text-slate-500 bg-blue-50 border border-blue-100 rounded p-2">
                {newStatus === "eligible" && "Patient is on the final eligibility list and ready for outreach."}
                {newStatus === "considering" && "Patient was contacted and is thinking about enrollment."}
                {newStatus === "declined" && "Patient was contacted and declined services after discussion."}
                {newStatus === "revoked" && "Patient was disqualified during outreach (e.g., no longer has insurance, moved out of state)."}
                {newStatus === "failed_contact" && "Patient could not be reached after required contact attempts."}
              </p>
            )}

            {newStatus === "prn" && (
              <p className="text-xs text-slate-500 bg-teal-50 border border-teal-100 rounded p-2">
                PRN patients have low or poor engagement but remain enrolled and active.
              </p>
            )}

            {newStatus === "inactive" && (
              <div>
                <label className="text-sm font-medium">Hold Reason</label>
                <Select value={holdReason} onValueChange={setHoldReason}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {HOLD_REASONS.map(r => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-slate-500 mt-1">Patient is temporarily on hold but remains enrolled.</p>
              </div>
            )}

            {newStatus === "unenrolled" && (
              <div>
                <label className="text-sm font-medium">Reason for Inactivation <span className="text-red-500">*</span></label>
                <Select value={unenrolledReason} onValueChange={setUnenrolledReason}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {INACTIVE_REASONS.map(r => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-slate-500 mt-1">This marks the patient as permanently inactive (was previously active).</p>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setStatusDialogOpen(false)}>Cancel</Button>
              <Button
                onClick={handleStatusChange}
                disabled={statusMutation.isPending || (newStatus === "unenrolled" && !unenrolledReason) || !newStatus}
              >
                {statusMutation.isPending ? "Updating..." : "Update Status"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>Bulk Enroll {bulkSelected.size} Patients</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-500">Enroll the selected patients in a program. A care plan will be auto-created for each.</p>
            <div>
              <label className="text-sm font-medium">Program</label>
              <Select value={bulkProgram} onValueChange={setBulkProgram}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["CCM","PCM","BHI","RPM","RTM","TCM","APCM","AWV"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setBulkOpen(false)}>Cancel</Button>
              <Button onClick={() => bulkEnrollMut.mutate()} disabled={bulkEnrollMut.isPending}>
                {bulkEnrollMut.isPending ? "Enrolling..." : `Enroll ${bulkSelected.size} Patients`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Auto-Assign Hold Reasons Dialog */}
      <Dialog open={autoAssignOpen} onOpenChange={(o) => { if (!autoAssignMutation.isPending) setAutoAssignOpen(o); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-violet-600" />
              Auto-Assign Hold Reasons
            </DialogTitle>
          </DialogHeader>
          {autoAssignPreview && (
            <div className="space-y-4">
              {autoAssignPreview.total === 0 ? (
                <p className="text-sm text-muted-foreground">All inactive patients already have hold reasons assigned. Nothing to update.</p>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    The following hold reasons will be assigned to <strong>{autoAssignPreview.total}</strong> inactive patient{autoAssignPreview.total !== 1 ? "s" : ""} that currently have no hold reason:
                  </p>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between rounded-md border px-3 py-2 bg-blue-50">
                      <span className="text-sm font-medium text-blue-800">Home Health Hold</span>
                      <span className="text-sm font-semibold text-blue-900">{autoAssignPreview.home_health_hold} patient{autoAssignPreview.home_health_hold !== 1 ? "s" : ""}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-md border px-3 py-2 bg-orange-50">
                      <span className="text-sm font-medium text-orange-800">Poor Engagement Hold</span>
                      <span className="text-sm font-semibold text-orange-900">{autoAssignPreview.poor_engagement_hold} patient{autoAssignPreview.poor_engagement_hold !== 1 ? "s" : ""}</span>
                    </div>
                    <div className="flex items-center justify-between rounded-md border px-3 py-2 bg-gray-50">
                      <span className="text-sm font-medium text-gray-700">General Hold</span>
                      <span className="text-sm font-semibold text-gray-800">{autoAssignPreview.general_hold} patient{autoAssignPreview.general_hold !== 1 ? "s" : ""}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Rules: Home Health Hold if patient has home health-related diagnoses (ICD-10: Z74, Z75, Z93, Z94, Z96, Z99 or home health/skilled nursing descriptions). Poor Engagement Hold if engagement score ≤ 3 or unscored. General Hold otherwise.
                  </p>
                </>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setAutoAssignOpen(false)} disabled={autoAssignMutation.isPending}>
                  Cancel
                </Button>
                {autoAssignPreview.total > 0 && (
                  <Button
                    className="bg-violet-600 hover:bg-violet-700 text-white"
                    onClick={() => autoAssignMutation.mutate()}
                    disabled={autoAssignMutation.isPending}
                  >
                    {autoAssignMutation.isPending ? "Applying…" : `Apply to ${autoAssignPreview.total} Patients`}
                  </Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
