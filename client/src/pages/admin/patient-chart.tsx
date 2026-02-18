import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  User,
  Phone,
  Mail,
  MapPin,
  Heart,
  ClipboardCheck,
  Activity,
  Shield,
  AlertTriangle,
  FileText,
  Thermometer,
  CheckCircle2,
  Loader2,
  Calendar,
  UserCheck,
  ChevronRight,
  Target,
  Clock,
  RefreshCw,
  Stethoscope,
  Pill,
  Siren,
  Eye,
  Bell,
  Monitor,
  CreditCard,
  FolderOpen,
} from "lucide-react";

interface PatientChartProps {
  practiceId: number;
  patientId: number;
  onBack: () => void;
}

export default function PatientChart({ practiceId, patientId, onBack }: PatientChartProps) {
  const [activeTab, setActiveTab] = useState("patient-info");
  const [selectedCarePlan, setSelectedCarePlan] = useState<any>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/admin/tc/sync-patient/${patientId}`, { method: "POST" });
      if (!res.ok) throw new Error("Sync failed");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/practices", practiceId, "patients", patientId, "detail"] });
      const parts = [];
      if (data.conditions?.synced > 0) parts.push(`${data.conditions.synced} conditions`);
      if (data.carePlanItems?.synced > 0) parts.push(`${data.carePlanItems.synced} care plan items`);
      if (data.goals?.synced > 0) parts.push(`${data.goals.synced} goals`);
      if (data.enrollments?.synced > 0) parts.push(`${data.enrollments.synced} enrollments`);
      if (data.medications?.synced > 0) parts.push(`${data.medications.synced} medications`);
      if (data.allergies?.synced > 0) parts.push(`${data.allergies.synced} allergies`);
      if (data.procedures?.synced > 0) parts.push(`${data.procedures.synced} procedures`);
      if (data.encounters?.synced > 0) parts.push(`${data.encounters.synced} encounters`);
      if (data.vitals?.synced > 0) parts.push(`${data.vitals.synced} vitals`);
      toast({
        title: "Patient Sync Complete",
        description: parts.length > 0 ? `Synced: ${parts.join(", ")}` : "Patient data is up to date",
      });
      if (data.errors?.length > 0) {
        console.warn("[Patient Sync] Errors:", data.errors);
      }
    },
    onError: () => {
      toast({ title: "Sync Failed", description: "Could not sync patient data from ThoroughCare", variant: "destructive" });
    },
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["/api/admin/practices", practiceId, "patients", patientId, "detail"],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/practices/${practiceId}/patients/${patientId}`);
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
      </div>
    );
  }

  if (error || !data?.success) {
    return (
      <div className="text-center py-20">
        <p className="text-sm text-red-500">Failed to load patient chart.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onBack}>
          <ArrowLeft className="w-3 h-3 mr-1" /> Back to Roster
        </Button>
      </div>
    );
  }

  const { patient, conditions, medications, allergies, vitals, enrollments, carePlans, insurance, procedures, encounters } = data;

  const ehrSourceBadge = (source: string | null) => {
    if (source === "athenaone") return <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">AthenaOne</span>;
    if (source === "thoroughcare") return <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">ThoroughCare</span>;
    return <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-50 text-slate-500 border border-slate-200">Manual</span>;
  };

  const statusBadge = (status: string) => {
    const isActive = status === "active" || status === "enrolled";
    return (
      <span className={`px-2 py-0.5 rounded text-xs font-medium ${isActive ? "bg-green-50 text-green-700 border border-green-200" : "bg-slate-100 text-slate-500 border border-slate-200"}`}>
        {status}
      </span>
    );
  };

  const surgicalHistory = procedures?.filter((p: any) => p.status === "completed") || [];
  const insuranceSummary = insurance?.map((ins: any) => ins.payerName).filter(Boolean).join(" | ") || "No insurance on file";
  const lastEncounter = encounters?.length > 0 ? encounters[0] : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to Roster
        </Button>
      </div>

      <Card className="border-amber-200 bg-gradient-to-r from-amber-50/50 to-white">
        <CardContent className="pt-5 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                <User className="w-7 h-7 text-amber-700" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  {patient.lastName}, {patient.firstName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  {statusBadge(patient.status || "active")}
                  {ehrSourceBadge(patient.ehrSource)}
                  {patient.mrn && <span className="text-xs text-slate-500">MRN: {patient.mrn}</span>}
                  {patient.thoroughcareId && <span className="text-xs text-slate-400">TC ID: {patient.thoroughcareId}</span>}
                </div>
              </div>
            </div>
            {patient.thoroughcareId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                className="border-amber-300 text-amber-700 hover:bg-amber-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${syncMutation.isPending ? "animate-spin" : ""}`} />
                {syncMutation.isPending ? "Syncing..." : "Sync from TC"}
              </Button>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-amber-100 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="text-slate-500"><strong className="text-slate-700">INSURANCE:</strong> {insuranceSummary}</span>
              {surgicalHistory.length > 0 && (
                <span className="text-slate-500">
                  <strong className="text-slate-700">Surgical Hx:</strong>{" "}
                  {surgicalHistory.map((p: any) => p.description).join(", ")}
                </span>
              )}
              {lastEncounter && (
                <span className="text-slate-500">
                  <strong className="text-slate-700">Last Visit:</strong>{" "}
                  {lastEncounter.startDate ? new Date(lastEncounter.startDate).toLocaleDateString() : "Unknown"}
                </span>
              )}
              {enrollments?.length > 0 && (
                <span className="text-slate-500">
                  <strong className="text-slate-700">Programs:</strong>{" "}
                  {enrollments.filter((e: any) => e.status === "enrolled").map((e: any) => e.programType).join(", ")}
                </span>
              )}
            </div>
            {patient.notes && (
              <p className="text-xs text-slate-500 italic bg-yellow-50 border border-yellow-100 rounded px-2 py-1">{patient.notes}</p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 mt-4 pt-3 border-t border-amber-100">
            <InfoField icon={Calendar} label="Date of Birth" value={patient.dateOfBirth || "\u2014"} />
            <InfoField icon={User} label="Gender" value={patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : "\u2014"} />
            <InfoField icon={Phone} label="Phone" value={patient.phone || "\u2014"} />
            <InfoField icon={Mail} label="Email" value={patient.email || "\u2014"} />
            <InfoField icon={MapPin} label="Address" value={[patient.address, patient.city, patient.state, patient.zipCode].filter(Boolean).join(", ") || "\u2014"} />
            <InfoField icon={UserCheck} label="Emergency Contact" value={patient.emergencyContactName ? `${patient.emergencyContactName}${patient.emergencyContactPhone ? ` (${patient.emergencyContactPhone})` : ""}` : "\u2014"} />
          </div>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full justify-start bg-white border rounded-lg h-auto p-1 flex-wrap gap-0.5">
          <TabsTrigger value="patient-info" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Patient Info
          </TabsTrigger>
          <TabsTrigger value="summary-of-care" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Summary of Care
          </TabsTrigger>
          <TabsTrigger value="care-management" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Care Management
          </TabsTrigger>
          <TabsTrigger value="clinical-data" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Clinical Data
          </TabsTrigger>
          <TabsTrigger value="encounters" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Encounters
          </TabsTrigger>
          <TabsTrigger value="billing" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Billing
          </TabsTrigger>
          <TabsTrigger value="alerts" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Alerts
          </TabsTrigger>
          <TabsTrigger value="documents" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Documents
          </TabsTrigger>
          <TabsTrigger value="devices" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Devices
          </TabsTrigger>
          <TabsTrigger value="insurance" className="rounded data-[state=active]:bg-amber-50 data-[state=active]:text-amber-700 text-xs px-3 py-1.5">
            Insurance
          </TabsTrigger>
        </TabsList>

        {/* Patient Info Tab */}
        <TabsContent value="patient-info" className="mt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Heart className="w-4 h-4 text-amber-600" /> Program Enrollments
                  <span className="text-xs text-slate-400 font-normal">({enrollments?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {enrollments?.length > 0 ? (
                  <div className="space-y-2">
                    {enrollments.map((e: any) => (
                      <div key={e.id} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2.5 border">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">{e.programType}</span>
                        </div>
                        {statusBadge(e.status)}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No program enrollments" />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-amber-600" /> Surgical History
                  <span className="text-xs text-slate-400 font-normal">({procedures?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {procedures?.length > 0 ? (
                  <div className="space-y-1.5">
                    {procedures.map((p: any) => (
                      <div key={p.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm">
                        <p className="font-medium">{p.description}</p>
                        <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
                          {p.performedDate && <span>Date: {new Date(p.performedDate).toLocaleDateString()}</span>}
                          {p.performer && <span>By: {p.performer}</span>}
                          {p.procedureCode && <span>Code: {p.procedureCode}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No surgical history recorded" />}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600" /> Insurance Overview
              </CardTitle>
            </CardHeader>
            <CardContent>
              {insurance?.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {insurance.map((ins: any) => (
                    <div key={ins.id} className="bg-slate-50 rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-sm">{ins.payerName || "Unknown Payer"}</p>
                        <Badge variant="outline" className="text-[10px]">{ins.insuranceType || "Primary"}</Badge>
                      </div>
                      {ins.planName && <p className="text-xs text-slate-500 mt-1">{ins.planName}</p>}
                      <div className="flex items-center gap-3 mt-1 text-xs text-slate-400">
                        {ins.memberId && <span>ID: {ins.memberId}</span>}
                        {ins.groupNumber && <span>Group: {ins.groupNumber}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : <EmptyState message="No insurance information" />}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Summary of Care Tab */}
        <TabsContent value="summary-of-care" className="mt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-600" /> Active Conditions
                  <span className="text-xs text-slate-400 font-normal">({conditions?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {conditions?.length > 0 ? (
                  <div className="space-y-1.5">
                    {conditions.map((c: any) => (
                      <div key={c.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm">
                        <p className="font-medium">{c.description || c.name}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          {c.icdCode && <span className="text-xs text-slate-400">ICD-10: {c.icdCode}</span>}
                          {c.onsetDate && <span className="text-xs text-slate-400">Onset: {c.onsetDate}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No conditions recorded" />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Pill className="w-4 h-4 text-amber-600" /> Current Medications
                  <span className="text-xs text-slate-400 font-normal">({medications?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {medications?.length > 0 ? (
                  <div className="space-y-1.5">
                    {medications.map((m: any) => (
                      <div key={m.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm">
                        <p className="font-medium">{m.name}</p>
                        <div className="flex items-center gap-3 mt-0.5 text-xs text-slate-400">
                          {m.dosage && <span>{m.dosage}</span>}
                          {m.frequency && <span>{m.frequency}</span>}
                          {m.prescribedBy && <span>Rx: {m.prescribedBy}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No medications recorded" />}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" /> Allergies
                  <span className="text-xs text-slate-400 font-normal">({allergies?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {allergies?.length > 0 ? (
                  <div className="space-y-1.5">
                    {allergies.map((a: any) => (
                      <div key={a.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                        <div>
                          <span className="font-medium">{a.allergen}</span>
                          {a.reaction && <span className="text-xs text-slate-400 ml-2">({a.reaction})</span>}
                        </div>
                        {a.severity && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${a.severity === "severe" || a.severity === "high" ? "bg-red-50 text-red-600 border border-red-200" : a.severity === "moderate" ? "bg-yellow-50 text-yellow-700 border border-yellow-200" : "bg-slate-50 text-slate-500 border border-slate-200"}`}>
                            {a.severity}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No allergies recorded" />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Thermometer className="w-4 h-4 text-amber-600" /> Recent Vitals
                  <span className="text-xs text-slate-400 font-normal">({vitals?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {vitals?.length > 0 ? (
                  <div className="space-y-1.5">
                    {vitals.slice(0, 8).map((v: any) => (
                      <div key={v.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                        <span className="font-medium">{v.vitalType}</span>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold">{v.value} {v.unit || ""}</span>
                          {v.recordedAt && <span className="text-slate-400">{new Date(v.recordedAt).toLocaleDateString()}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No vitals recorded" />}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Care Management Tab */}
        <TabsContent value="care-management" className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-amber-600" /> Care Plans
                  <span className="text-xs text-slate-400 font-normal">({carePlans?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {carePlans?.length > 0 ? (
                  <div className="space-y-2">
                    {carePlans.map((cp: any) => (
                      <button
                        key={cp.id}
                        onClick={() => setSelectedCarePlan(cp)}
                        className="w-full text-left bg-slate-50 rounded-lg border p-3 hover:bg-amber-50/50 hover:border-amber-200 transition-colors cursor-pointer group"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <ClipboardCheck className="w-4 h-4 text-amber-600 shrink-0" />
                            <span className="text-sm font-semibold">{cp.title}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {statusBadge(cp.status)}
                            <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 transition-colors" />
                          </div>
                        </div>
                        {cp.items?.length > 0 && (() => {
                          const goals = cp.items.filter((i: any) => i.itemType === "goal");
                          const interventions = cp.items.filter((i: any) => i.itemType === "intervention");
                          const barriers = cp.items.filter((i: any) => i.itemType === "barrier");
                          return (
                            <div className="mt-2 flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                              {goals.length > 0 && <span className="bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">{goals.length} Goals</span>}
                              {interventions.length > 0 && <span className="bg-purple-50 text-purple-600 px-1.5 py-0.5 rounded">{interventions.length} Interventions</span>}
                              {barriers.length > 0 && <span className="bg-orange-50 text-orange-600 px-1.5 py-0.5 rounded">{barriers.length} Barriers</span>}
                            </div>
                          );
                        })()}
                      </button>
                    ))}
                  </div>
                ) : <EmptyState message="No care plans - run a TC sync to pull care plan data" />}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Clinical Data Tab */}
        <TabsContent value="clinical-data" className="mt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity className="w-4 h-4 text-amber-600" /> Conditions
                  <span className="text-xs text-slate-400 font-normal">({conditions?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {conditions?.length > 0 ? (
                  <div className="space-y-1.5">
                    {conditions.map((c: any) => (
                      <div key={c.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm">
                        <p className="font-medium">{c.description || c.name}</p>
                        {c.icdCode && <p className="text-xs text-slate-400 mt-0.5">ICD-10: {c.icdCode}</p>}
                        {c.onsetDate && <p className="text-xs text-slate-400">Onset: {c.onsetDate}</p>}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No conditions recorded" />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Pill className="w-4 h-4 text-amber-600" /> Medications
                  <span className="text-xs text-slate-400 font-normal">({medications?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {medications?.length > 0 ? (
                  <div className="space-y-1.5">
                    {medications.map((m: any) => (
                      <div key={m.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm">
                        <p className="font-medium">{m.name}</p>
                        {m.dosage && <p className="text-xs text-slate-400 mt-0.5">{m.dosage}</p>}
                        {m.frequency && <p className="text-xs text-slate-400">{m.frequency}</p>}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No medications recorded" />}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" /> Allergies
                  <span className="text-xs text-slate-400 font-normal">({allergies?.length || 0})</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {allergies?.length > 0 ? (
                  <div className="space-y-1.5">
                    {allergies.map((a: any) => (
                      <div key={a.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                        <span className="font-medium">{a.allergen}</span>
                        {a.severity && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${a.severity === "severe" || a.severity === "high" ? "bg-red-50 text-red-600 border border-red-200" : a.severity === "moderate" ? "bg-yellow-50 text-yellow-700 border border-yellow-200" : "bg-slate-50 text-slate-500 border border-slate-200"}`}>
                            {a.severity}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : <EmptyState message="No allergies recorded" />}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Thermometer className="w-4 h-4 text-amber-600" /> Vitals / Observations
                <span className="text-xs text-slate-400 font-normal">({vitals?.length || 0})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {vitals?.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-slate-50/50">
                        <th className="text-left py-2 px-3 font-medium">Type</th>
                        <th className="text-left py-2 px-3 font-medium">Value</th>
                        <th className="text-left py-2 px-3 font-medium">Unit</th>
                        <th className="text-left py-2 px-3 font-medium">Date</th>
                        <th className="text-left py-2 px-3 font-medium">Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vitals.map((v: any) => (
                        <tr key={v.id} className="border-b">
                          <td className="py-2 px-3 font-medium">{v.vitalType}</td>
                          <td className="py-2 px-3">{v.value}</td>
                          <td className="py-2 px-3 text-slate-500">{v.unit || "\u2014"}</td>
                          <td className="py-2 px-3 text-slate-500">{v.recordedAt ? new Date(v.recordedAt).toLocaleDateString() : "\u2014"}</td>
                          <td className="py-2 px-3">
                            {v.source === "thoroughcare" ? (
                              <span className="text-xs bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded border border-amber-200">TC</span>
                            ) : (
                              <span className="text-xs bg-slate-50 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200">{v.source || "Manual"}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <EmptyState message="No vitals recorded" />}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Encounters Tab */}
        <TabsContent value="encounters" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Eye className="w-4 h-4 text-amber-600" /> Visit History
                <span className="text-xs text-slate-400 font-normal">({encounters?.length || 0})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {encounters?.length > 0 ? (
                <div className="space-y-2">
                  {encounters.map((enc: any) => (
                    <div key={enc.id} className="bg-slate-50 rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Eye className="w-4 h-4 text-slate-400" />
                          <span className="text-sm font-semibold capitalize">{enc.encounterType.replace(/-/g, " ")}</span>
                        </div>
                        {statusBadge(enc.status)}
                      </div>
                      <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-500">
                        {enc.startDate && (
                          <div>
                            <span className="text-slate-400 block">Date</span>
                            <span className="font-medium">{new Date(enc.startDate).toLocaleDateString()}</span>
                          </div>
                        )}
                        {enc.provider && (
                          <div>
                            <span className="text-slate-400 block">Provider</span>
                            <span className="font-medium">{enc.provider}</span>
                          </div>
                        )}
                        {enc.location && (
                          <div>
                            <span className="text-slate-400 block">Location</span>
                            <span className="font-medium">{enc.location}</span>
                          </div>
                        )}
                        {enc.reasonDisplay && (
                          <div>
                            <span className="text-slate-400 block">Reason</span>
                            <span className="font-medium">{enc.reasonDisplay}</span>
                          </div>
                        )}
                      </div>
                      {enc.description && enc.description !== enc.reasonDisplay && (
                        <p className="text-xs text-slate-500 mt-2">{enc.description}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : <EmptyState message="No encounters recorded - run a TC sync to pull visit history" />}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Billing Tab */}
        <TabsContent value="billing" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600" /> Billing Information
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {enrollments?.length > 0 && (
                  <div>
                    <p className="text-xs text-slate-400 uppercase font-medium mb-2">Active Programs</p>
                    <div className="space-y-1.5">
                      {enrollments.filter((e: any) => e.status === "enrolled").map((e: any) => (
                        <div key={e.id} className="bg-slate-50 rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                          <span className="font-medium">{e.programType}</span>
                          <span className="text-xs text-slate-400">Enrolled: {new Date(e.enrolledAt).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <EmptyState message="Detailed billing/claims data available in the Billing module" />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Alerts Tab */}
        <TabsContent value="alerts" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-600" /> Alerts & Notifications
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EmptyState message="No alerts - alert data is managed within ThoroughCare" />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Documents Tab */}
        <TabsContent value="documents" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-600" /> Documents
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EmptyState message="Document management is handled within ThoroughCare" />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Devices Tab */}
        <TabsContent value="devices" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <Monitor className="w-4 h-4 text-amber-600" /> RPM Devices
              </CardTitle>
            </CardHeader>
            <CardContent>
              {enrollments?.some((e: any) => e.programType === "RPM" && e.status === "enrolled") ? (
                <div className="bg-green-50 rounded-lg border border-green-200 p-3">
                  <p className="text-sm font-medium text-green-700">RPM Enrolled</p>
                  <p className="text-xs text-green-600 mt-1">Patient is enrolled in Remote Patient Monitoring. Device data is managed within ThoroughCare.</p>
                </div>
              ) : (
                <EmptyState message="No RPM enrollment - device data not available" />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Insurance Tab */}
        <TabsContent value="insurance" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-600" /> Insurance Coverage
                <span className="text-xs text-slate-400 font-normal">({insurance?.length || 0})</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {insurance?.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {insurance.map((ins: any) => (
                    <div key={ins.id} className="bg-slate-50 rounded-lg border p-3">
                      <p className="font-semibold text-sm">{ins.payerName || "Unknown Payer"}</p>
                      {ins.planName && <p className="text-xs text-slate-500 mt-1">{ins.planName}</p>}
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        {ins.memberId && (
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase">Member ID</p>
                            <p className="text-xs font-medium">{ins.memberId}</p>
                          </div>
                        )}
                        {ins.groupNumber && (
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase">Group #</p>
                            <p className="text-xs font-medium">{ins.groupNumber}</p>
                          </div>
                        )}
                        {ins.coverageType && (
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase">Type</p>
                            <p className="text-xs font-medium capitalize">{ins.coverageType}</p>
                          </div>
                        )}
                        {ins.insuranceType && (
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase">Priority</p>
                            <p className="text-xs font-medium capitalize">{ins.insuranceType}</p>
                          </div>
                        )}
                        {ins.effectiveDate && (
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase">Effective</p>
                            <p className="text-xs font-medium">{ins.effectiveDate}</p>
                          </div>
                        )}
                        {ins.status && (
                          <div>
                            <p className="text-[10px] text-slate-400 uppercase">Status</p>
                            <p className="text-xs font-medium capitalize">{ins.status}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : <EmptyState message="No insurance information" />}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!selectedCarePlan} onOpenChange={(open) => !open && setSelectedCarePlan(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-amber-600" />
              {selectedCarePlan?.title}
            </DialogTitle>
          </DialogHeader>
          {selectedCarePlan && (() => {
            const goals = selectedCarePlan.items?.filter((i: any) => i.itemType === "goal") || [];
            const interventions = selectedCarePlan.items?.filter((i: any) => i.itemType === "intervention") || [];
            const barriers = selectedCarePlan.items?.filter((i: any) => i.itemType === "barrier") || [];
            const other = selectedCarePlan.items?.filter((i: any) => !["goal", "intervention", "barrier"].includes(i.itemType)) || [];
            const hasItems = selectedCarePlan.items?.length > 0;

            const renderItemList = (items: any[], label: string, headingClass: string, iconClass: string, icon: any) => {
              if (items.length === 0) return null;
              const IconComp = icon;
              const completed = items.filter((i: any) => i.status === "completed").length;
              const inProgress = items.filter((i: any) => i.status === "active" || i.status === "in-progress").length;
              return (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className={`text-sm font-semibold flex items-center gap-2 ${headingClass}`}>
                      <IconComp className={`w-4 h-4 ${iconClass}`} />
                      {label}
                    </h4>
                    <div className="flex items-center gap-2 text-xs">
                      {completed > 0 && <span className="text-green-600">{completed} Achieved</span>}
                      {inProgress > 0 && <span className="text-blue-600">{inProgress} In Progress</span>}
                      {items.length - completed - inProgress > 0 && <span className="text-slate-400">{items.length - completed - inProgress} Pending</span>}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {items.map((item: any) => (
                      <div key={item.id} className={`rounded-lg border px-3 py-2 ${item.status === "completed" ? "bg-green-50/50 border-green-200" : "bg-slate-50"}`}>
                        <div className="flex items-start gap-2">
                          {item.status === "completed" ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                          ) : (
                            <div className="w-3.5 h-3.5 rounded-full border-2 border-slate-300 mt-0.5 shrink-0" />
                          )}
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm ${item.status === "completed" ? "line-through text-slate-400" : "text-slate-700"}`}>
                              {item.description}
                            </p>
                            {(item.targetDate || item.completedAt) && (
                              <div className="flex items-center gap-3 mt-1 flex-wrap">
                                {item.targetDate && (
                                  <span className="text-xs text-slate-400 flex items-center gap-1">
                                    <Calendar className="w-3 h-3" /> Target: {item.targetDate}
                                  </span>
                                )}
                                {item.completedAt && (
                                  <span className="text-xs text-green-600">
                                    Completed: {new Date(item.completedAt).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                            )}
                            {item.notes && <p className="text-xs text-slate-500 mt-1 italic">{item.notes}</p>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            };

            return (
              <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                <div className="flex items-center gap-3 text-sm">
                  {statusBadge(selectedCarePlan.status)}
                  <span className="text-slate-400">|</span>
                  <span className="text-xs text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    Created {selectedCarePlan.createdAt ? new Date(selectedCarePlan.createdAt).toLocaleDateString() : "\u2014"}
                  </span>
                </div>

                {hasItems ? (
                  <div className="space-y-4">
                    {renderItemList(goals, "Goals", "text-blue-700", "text-blue-500", Target)}
                    {renderItemList(interventions, "Interventions", "text-purple-700", "text-purple-500", Activity)}
                    {renderItemList(barriers, "Barriers", "text-orange-700", "text-orange-500", AlertTriangle)}
                    {renderItemList(other, "Other Items", "text-slate-700", "text-slate-500", FileText)}
                  </div>
                ) : (
                  <div className="text-center py-8 bg-slate-50 rounded-lg border border-dashed">
                    <Target className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm text-slate-400">No goals or items synced yet</p>
                    <p className="text-xs text-slate-400 mt-1">Run a ThoroughCare sync to pull in goals, interventions, and barriers</p>
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InfoField({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="text-[10px] text-slate-400 uppercase tracking-wide">{label}</p>
        <p className="text-sm text-slate-700 truncate">{value}</p>
      </div>
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="text-center py-6">
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}
