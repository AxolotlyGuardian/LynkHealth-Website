import { useState, useMemo, useEffect, useCallback, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ReferenceLine, Area, AreaChart,
} from "recharts";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowLeft, User, Phone, Mail, MapPin, Heart, ClipboardCheck, Activity,
  AlertTriangle, FileText, Thermometer, CheckCircle2, Loader2, Calendar,
  UserCheck, ChevronRight, ChevronDown, Target, Clock, RefreshCw, Stethoscope, Pill,
  Eye, Monitor, CreditCard, FolderOpen, MessageSquare, CircleDot, Shield,
  TrendingUp, TrendingDown, Minus, Droplets, Gauge, Package, Truck, Plus, Replace, X,
  Bell, BellOff, Settings, Save, AlertCircle, BarChart3, Trash2, Syringe, FlaskConical, ClipboardList,
  PhoneCall,
} from "lucide-react";
import { PatientContactPanel } from "@/components/voice/PatientContactPanel";
import { Textarea } from "@/components/ui/textarea";
import { getApplicableCareGaps as getApplicableCareGapsUtil, categorizeCareGaps, CATEGORY_LABELS, type MIPSCareGap } from "@shared/mips-care-gaps";

interface PatientChartProps {
  practiceId: number;
  patientId: number;
  onBack: () => void;
}

export default function PatientChart({ practiceId, patientId, onBack }: PatientChartProps) {
  const [activeTab, setActiveTab] = useState("patient-info");
  const [selectedCarePlan, setSelectedCarePlan] = useState<any>(null);
  const [showContactPanel, setShowContactPanel] = useState(false);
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
      if (data.timeLogs?.synced > 0) parts.push(`${data.timeLogs.synced} time logs`);
      if (data.insurance?.synced > 0) parts.push(`${data.insurance.synced} insurance`);
      if (data.careTeams?.synced > 0) parts.push(`${data.careTeams.synced} care teams`);
      if (data.appointments?.synced > 0) parts.push(`${data.appointments.synced} appointments`);
      if (data.clinicalImpressions?.synced > 0) parts.push(`${data.clinicalImpressions.synced} clinical notes`);
      if (data.documents?.synced > 0) parts.push(`${data.documents.synced} documents`);
      if (data.flags?.synced > 0) parts.push(`${data.flags.synced} flags`);
      if (data.riskAssessments?.synced > 0) parts.push(`${data.riskAssessments.synced} risk assessments`);
      if (data.tcClaims?.synced > 0) parts.push(`${data.tcClaims.synced} claims`);
      if (data.demographics?.updated) parts.push("demographics updated");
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
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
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

  const { patient, conditions, medications, allergies, vitals, enrollments, carePlans, insurance, procedures, encounters, timeLogs, careTeams, appointments, clinicalImpressions, documents, flags, flagAssignments, riskAssessments, tcClaims, carePlanNotes, immunizations, labResults, screenings, careTeamMembers } = data;

  const rpmEnrolled = enrollments?.some((e: any) => e.programType === "RPM" && e.status === "enrolled");

  const ehrSourceBadge = (source: string | null) => {
    if (source === "athenaone") return <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">AthenaOne</span>;
    if (source === "thoroughcare") return <span className="px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">ThoroughCare</span>;
    return <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-50 text-slate-500 border border-slate-200">Manual</span>;
  };

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      active: "bg-green-50 text-green-700 border border-green-200",
      enrolled: "bg-green-50 text-green-700 border border-green-200",
      eligible: "bg-blue-50 text-blue-700 border border-blue-200",
      inactive: "bg-amber-50 text-amber-700 border border-amber-200",
      unenrolled: "bg-red-50 text-red-700 border border-red-200",
    };
    const labels: Record<string, string> = {
      inactive: "Inactive (PRN)",
    };
    return (
      <span className={`px-2 py-0.5 rounded text-xs font-medium ${styles[status] || "bg-slate-100 text-slate-500 border border-slate-200"}`}>
        {labels[status] || status}
      </span>
    );
  };

  const surgicalHistory = procedures?.filter((p: any) => p.status === "completed") || [];
  const insuranceSummary = insurance?.map((ins: any) => ins.payerName).filter(Boolean).join(" | ") || "No insurance on file";
  const lastEncounter = encounters?.length > 0 ? encounters[0] : null;
  const activeEnrollments = enrollments?.filter((e: any) => e.status === "enrolled") || [];
  const fullName = `${patient.lastName}, ${patient.firstName}${patient.middleName ? " " + patient.middleName : ""}`;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack} className="text-slate-500 hover:text-slate-700">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to Roster
        </Button>
      </div>

      <Card className="border-blue-200 bg-gradient-to-r from-blue-50/50 to-white">
        <CardContent className="pt-5 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                <User className="w-7 h-7 text-blue-700" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-800">{fullName}</h2>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  {statusBadge(patient.status || "active")}
                  {ehrSourceBadge(patient.ehrSource)}
                  {patient.riskLevel && patient.riskLevel !== "low" && (
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      patient.riskLevel === "high" ? "bg-red-50 text-red-700 border border-red-200" :
                      patient.riskLevel === "medium" ? "bg-orange-50 text-orange-700 border border-orange-200" :
                      "bg-blue-50 text-blue-700 border border-blue-200"
                    }`}>
                      {patient.riskLevel.charAt(0).toUpperCase() + patient.riskLevel.slice(1)} Risk
                    </span>
                  )}
                  {patient.mrn && <span className="text-xs text-slate-500">MRN: {patient.mrn}</span>}
                  {patient.thoroughcareId && <span className="text-xs text-slate-400">TC ID: {patient.thoroughcareId}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-500">
                  {patient.careManagerName && (
                    <span><strong className="text-slate-700">Care Manager:</strong> {patient.careManagerName}</span>
                  )}
                  {patient.primaryProviderName && (
                    <span><strong className="text-slate-700">Primary Provider:</strong> {patient.primaryProviderName}</span>
                  )}
                  {patient.location && (
                    <span><strong className="text-slate-700">Location:</strong> {patient.location}</span>
                  )}
                </div>
                {flagAssignments && flagAssignments.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-xs text-slate-500 font-medium mr-1">Flags:</span>
                    {flagAssignments.map((fa: any) => {
                      const colorMap: Record<string, string> = {
                        blue: "bg-blue-500 text-white",
                        green: "bg-green-500 text-white",
                        red: "bg-red-500 text-white",
                        orange: "bg-orange-500 text-white",
                        purple: "bg-purple-500 text-white",
                        yellow: "bg-yellow-400 text-gray-900",
                        pink: "bg-pink-500 text-white",
                        teal: "bg-teal-500 text-white",
                        gray: "bg-gray-400 text-white",
                        indigo: "bg-indigo-500 text-white",
                      };
                      const cls = colorMap[fa.flagColor] || colorMap.blue;
                      return (
                        <span key={fa.id} className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${cls}`}>{fa.flagName}</span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            {patient.thoroughcareId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
                className="border-blue-300 text-blue-700 hover:bg-blue-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${syncMutation.isPending ? "animate-spin" : ""}`} />
                {syncMutation.isPending ? "Syncing..." : "Sync from TC"}
              </Button>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-blue-100 space-y-2">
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
              {activeEnrollments.length > 0 && (
                <span className="text-slate-500">
                  <strong className="text-slate-700">Programs:</strong>{" "}
                  {activeEnrollments.map((e: any) => e.programType).join(", ")}
                </span>
              )}
            </div>
            {patient.notes && (
              <p className="text-xs text-slate-500 italic bg-yellow-50 border border-yellow-100 rounded px-2 py-1">{patient.notes}</p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 mt-4 pt-3 border-t border-blue-100">
            <InfoField icon={Calendar} label="Date of Birth" value={patient.dateOfBirth || "—"} />
            <InfoField icon={User} label="Gender" value={patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : "—"} />
            <div className="flex items-start gap-2">
              <PhoneCall className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] text-slate-400 uppercase tracking-wide">Phone</p>
                <div className="flex items-center gap-1">
                  {patient.phone ? (
                    <button
                      onClick={() => setShowContactPanel(true)}
                      className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline cursor-pointer group transition-colors"
                      title="Click to call or text"
                    >
                      <Phone className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                      {patient.phone}
                    </button>
                  ) : (
                    <p className="text-sm text-slate-700">—</p>
                  )}
                  {patient.phoneNotes && (
                    <span className="relative group">
                      <MessageSquare className="w-3 h-3 text-blue-500 cursor-help" />
                      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 px-2 py-1 bg-slate-800 text-white text-[10px] rounded shadow-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                        {patient.phoneNotes}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <InfoField icon={Mail} label="Email" value={patient.email || "—"} />
            <InfoField icon={MapPin} label="Address" value={[patient.address, patient.city, patient.state, patient.zipCode].filter(Boolean).join(", ") || "—"} />
            <InfoField icon={UserCheck} label="Emergency Contact" value={patient.emergencyContactName ? `${patient.emergencyContactName}${patient.emergencyContactPhone ? ` (${patient.emergencyContactPhone})` : ""}` : "—"} />
          </div>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className={`w-full grid ${rpmEnrolled ? 'grid-cols-10' : 'grid-cols-9'} bg-white border rounded-lg h-auto p-1`}>
          {[
            { value: "patient-info", label: "Patient Info" },
            { value: "summary-of-care", label: "Summary" },
            { value: "care-management", label: "Care Mgmt" },
            { value: "clinical-data", label: "Clinical" },
            { value: "encounters", label: "Encounters" },
            { value: "billing", label: "Billing" },
            { value: "time-logs", label: "Time Logs" },
            { value: "documents", label: "Documents" },
            ...(rpmEnrolled ? [{ value: "devices", label: "RPM Devices" }] : []),
            { value: "insurance", label: "Insurance" },
          ].map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="rounded data-[state=active]:bg-blue-50 data-[state=active]:text-blue-700 text-xs py-1.5"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <PatientInfoTab enrollments={enrollments} procedures={procedures} insurance={insurance} patient={patient} statusBadge={statusBadge} careTeams={careTeams} careTeamMembers={careTeamMembers} flags={flags} riskAssessments={riskAssessments} />
        <SummaryOfCareTab conditions={conditions} medications={medications} allergies={allergies} vitals={vitals} enrollments={enrollments} />
        <CareManagementTab carePlans={carePlans} statusBadge={statusBadge} setSelectedCarePlan={setSelectedCarePlan} conditions={conditions} vitals={vitals} timeLogs={timeLogs} encounters={encounters} enrollments={enrollments} carePlanNotes={carePlanNotes} clinicalImpressions={clinicalImpressions} patient={patient} />
        <ClinicalDataTab conditions={conditions} medications={medications} allergies={allergies} vitals={vitals} clinicalImpressions={clinicalImpressions} patientId={patientId} practiceId={practiceId} immunizations={immunizations} labResults={labResults} screenings={screenings} />
        <EncountersTab encounters={encounters} appointments={appointments} />
        <BillingTab enrollments={enrollments} tcClaims={tcClaims} patient={patient} />
        <TimeLogsTab timeLogs={timeLogs} />
        <DocumentsTab documents={documents} />
        {rpmEnrolled && <DevicesTab patient={patient} patientId={patientId} />}
        <InsuranceTab insurance={insurance} />
      </Tabs>

      <CarePlanDialog
        selectedCarePlan={selectedCarePlan}
        onClose={() => setSelectedCarePlan(null)}
        statusBadge={statusBadge}
      />

      {patient && (
        <PatientContactPanel
          open={showContactPanel}
          onClose={() => setShowContactPanel(false)}
          patient={patient}
          patientId={patientId}
        />
      )}
    </div>
  );
}

function RecentVitalsDisplay({ vitals }: { vitals: any[] }) {
  const vitalTypeConfig: Record<string, { icon: any; color: string; bg: string; border: string }> = {
    "Blood Pressure": { icon: Heart, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-200" },
    "Pulse": { icon: Activity, color: "text-red-500", bg: "bg-red-50", border: "border-red-200" },
    "Weight": { icon: Gauge, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-200" },
    "BMI": { icon: User, color: "text-indigo-600", bg: "bg-indigo-50", border: "border-indigo-200" },
    "Blood Glucose": { icon: Droplets, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-200" },
    "Temperature": { icon: Thermometer, color: "text-orange-500", bg: "bg-orange-50", border: "border-orange-200" },
    "SpO2": { icon: Activity, color: "text-cyan-600", bg: "bg-cyan-50", border: "border-cyan-200" },
    "Respiratory Rate": { icon: Activity, color: "text-teal-600", bg: "bg-teal-50", border: "border-teal-200" },
  };
  const defaultConfig = { icon: Thermometer, color: "text-slate-600", bg: "bg-slate-50", border: "border-slate-200" };

  const grouped = useMemo(() => {
    const groups: Record<string, any[]> = {};
    vitals.forEach((v: any) => {
      const type = v.vitalType || "Other";
      if (!groups[type]) groups[type] = [];
      groups[type].push(v);
    });
    Object.values(groups).forEach(arr => arr.sort((a: any, b: any) => {
      const da = a.recordedAt ? new Date(a.recordedAt).getTime() : 0;
      const db = b.recordedAt ? new Date(b.recordedAt).getTime() : 0;
      return db - da;
    }));
    return groups;
  }, [vitals]);

  const getTrend = (readings: any[]) => {
    if (readings.length < 2) return null;
    const latest = parseFloat(readings[0].value) || 0;
    const previous = parseFloat(readings[1].value) || 0;
    if (latest > previous) return "up";
    if (latest < previous) return "down";
    return "stable";
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {Object.entries(grouped).map(([type, readings]) => {
        const config = vitalTypeConfig[type] || defaultConfig;
        const Icon = config.icon;
        const latest = readings[0];
        const trend = getTrend(readings);
        return (
          <div key={type} className={`rounded-lg border ${config.border} ${config.bg} p-3`}>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-1.5">
                <Icon className={`w-3.5 h-3.5 ${config.color}`} />
                <span className={`text-xs font-semibold ${config.color}`}>{type}</span>
              </div>
              {trend && (
                <div className="flex items-center gap-0.5">
                  {trend === "up" && <TrendingUp className="w-3 h-3 text-rose-500" />}
                  {trend === "down" && <TrendingDown className="w-3 h-3 text-blue-500" />}
                  {trend === "stable" && <Minus className="w-3 h-3 text-slate-400" />}
                </div>
              )}
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold text-slate-800">{latest.value}</span>
              {latest.unit && <span className="text-xs text-slate-500">{latest.unit}</span>}
            </div>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[10px] text-slate-400">
                {latest.recordedAt ? new Date(latest.recordedAt).toLocaleDateString() : "—"}
              </span>
              <span className="text-[10px] text-slate-400">{readings.length} reading{readings.length !== 1 ? "s" : ""}</span>
            </div>
            {readings.length > 1 && (
              <div className="mt-2 pt-2 border-t border-slate-200/60 space-y-0.5">
                {readings.slice(1, 4).map((r: any, i: number) => (
                  <div key={i} className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{r.value} {r.unit || ""}</span>
                    <span>{r.recordedAt ? new Date(r.recordedAt).toLocaleDateString() : ""}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const CARE_TEAM_ROLE_LABELS: Record<string, string> = {
  ccm_cm: "CCM CM",
  rpm_cm: "RPM CM",
  bhi_cm: "BHI CM",
  supervisor: "Supervisor",
  clinic_nurse: "Clinic Nurse",
  proxy_cm: "Proxy CM",
  outreach_cm: "Outreach CM",
  intake_specialist: "Intake Specialist",
};

function PatientInfoTab({ enrollments, procedures, insurance, patient, statusBadge, careTeams, careTeamMembers, flags, riskAssessments }: any) {
  const warningAlerts = riskAssessments?.filter((r: any) => r.severity === "warning" || r.severity === "caution") || [];

  return (
    <TabsContent value="patient-info" className="mt-4 space-y-4">
      {warningAlerts.length > 0 && (
        <Card className="bg-red-50/50 border-red-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-4 h-4" /> Risk Alerts
              <span className="text-xs text-red-400 font-normal">({warningAlerts.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1.5">
              {warningAlerts.map((r: any) => (
                <div key={r.id} className={`bg-white rounded-lg border px-3 py-2 text-sm flex items-center justify-between ${r.severity === "warning" ? "border-red-200" : "border-amber-200"}`}>
                  <div className="flex items-center gap-2">
                    <Activity className={`w-3.5 h-3.5 ${r.severity === "warning" ? "text-red-500" : "text-amber-500"}`} />
                    <span className="font-medium">{r.code || "Risk Alert"}</span>
                    {r.value && <span className="text-xs text-slate-500">({r.value})</span>}
                  </div>
                  <Badge variant="outline" className={`text-[10px] ${r.severity === "warning" ? "bg-red-50 text-red-700 border-red-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}>
                    {r.severity}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border shadow-sm">
          <CardHeader className="pb-3 border-b bg-slate-50/80">
            <CardTitle className="text-sm flex items-center gap-2">
              <Heart className="w-4 h-4 text-rose-500" /> Program Enrollments
              <span className="text-xs text-slate-400 font-normal">({enrollments?.length || 0})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            {enrollments?.length > 0 ? (
              <div className="space-y-2.5">
                {enrollments.map((e: any) => (
                  <div key={e.id} className="flex items-center justify-between bg-white rounded-lg px-4 py-3 border border-slate-200 hover:border-slate-300 transition-colors">
                    <div>
                      <span className="font-bold text-sm text-slate-800">{e.programType}</span>
                      {e.enrolledAt && (
                        <p className="text-xs text-slate-400 mt-0.5">Enrolled: {new Date(e.enrolledAt).toLocaleDateString()}</p>
                      )}
                    </div>
                    <span className={`px-2.5 py-1 rounded text-xs font-medium border ${e.status === "enrolled" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-600 border-slate-200"}`}>
                      {e.status || "—"}
                    </span>
                  </div>
                ))}
              </div>
            ) : <EmptyState message="No program enrollments" />}
          </CardContent>
        </Card>

        <Card className="border shadow-sm">
          <CardHeader className="pb-3 border-b bg-slate-50/80">
            <CardTitle className="text-sm flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-blue-600" /> Care Team
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <div className="space-y-2.5">
              <div className="bg-white rounded-lg border border-slate-200 px-4 py-3">
                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">Primary Provider</p>
                <p className="text-sm font-semibold text-slate-800 mt-0.5">{patient.primaryProviderName || "Not assigned"}</p>
              </div>
              {careTeamMembers?.length > 0 ? (
                careTeamMembers.map((member: any) => (
                  <div key={member.id} className="bg-white rounded-lg border border-slate-200 px-4 py-3">
                    <p className="text-[10px] text-blue-500 uppercase tracking-wider font-medium">
                      {CARE_TEAM_ROLE_LABELS[member.role] || member.role?.replace(/_/g, " ")}
                    </p>
                    <p className="text-sm font-semibold text-slate-800 mt-0.5">{member.memberName}</p>
                    {member.notes && <p className="text-xs text-slate-400 mt-0.5">{member.notes}</p>}
                  </div>
                ))
              ) : patient.careManagerName ? (
                <div className="bg-white rounded-lg border border-slate-200 px-4 py-3">
                  <p className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">Care Manager</p>
                  <p className="text-sm font-semibold text-slate-800 mt-0.5">{patient.careManagerName}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">No care team members assigned</p>
              )}
              {careTeams?.map((team: any) => {
                let parsedParticipants: any[] = [];
                try {
                  parsedParticipants = typeof team.participants === "string" ? JSON.parse(team.participants) : (team.participants || []);
                } catch { parsedParticipants = []; }
                return (
                  <div key={team.id} className="bg-white rounded-lg border border-slate-200 px-4 py-3">
                    <p className="text-[10px] text-slate-400 uppercase tracking-wider font-medium">TC Care Team</p>
                    {parsedParticipants.length > 0 ? (
                      <div className="mt-1 space-y-0.5">
                        {parsedParticipants.map((p: any, i: number) => (
                          <p key={i} className="text-sm text-slate-700">
                            <span className="capitalize text-slate-400 text-xs">{p.role?.replace(/_/g, " ")}:</span>{" "}
                            <span className="font-medium">{p.display || p.name || "—"}</span>
                          </p>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm font-medium text-slate-700 mt-0.5">{team.name || "—"}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border shadow-sm">
        <CardHeader className="pb-3 border-b bg-slate-50/80">
          <CardTitle className="text-sm flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-blue-500" /> Surgical History
            <span className="text-xs text-slate-400 font-normal">({procedures?.length || 0})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          {procedures?.length > 0 ? (
            <div className="space-y-2">
              {procedures.map((p: any) => (
                <div key={p.id} className="bg-white rounded-lg border border-slate-200 px-4 py-3 hover:border-slate-300 transition-colors">
                  <p className="font-semibold text-sm text-slate-800">{p.description}</p>
                  <div className="flex items-center gap-4 mt-1 text-xs text-slate-400">
                    {p.performedDate && <span>Date: {new Date(p.performedDate).toLocaleDateString()}</span>}
                    {p.performer && <span>By: {p.performer}</span>}
                    {p.procedureCode && <span>Code: {p.procedureCode}</span>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-center text-sm text-blue-400 py-6">No surgical history recorded</p>
          )}
        </CardContent>
      </Card>

      <Card className="border shadow-sm">
        <CardHeader className="pb-3 border-b bg-slate-50/80">
          <CardTitle className="text-sm flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-500" /> Insurance Overview
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          {insurance?.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {insurance.map((ins: any) => (
                <div key={ins.id} className="bg-white rounded-lg border border-slate-200 p-4 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-bold text-sm text-slate-800">{ins.payerName || "Unknown Payer"}</p>
                      <p className="text-xs text-slate-400 mt-0.5">insurance</p>
                    </div>
                    <span className={`px-2.5 py-1 rounded text-[10px] font-medium border ${ins.insuranceType?.toLowerCase() === "primary" ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>
                      {ins.insuranceType || "primary"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-2 text-xs text-slate-400">
                    {ins.memberId && <span>ID: {ins.memberId}</span>}
                    {ins.groupNumber && <span>Group: {ins.groupNumber}</span>}
                    {ins.planName && <span>{ins.planName}</span>}
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyState message="No insurance information" />}
        </CardContent>
      </Card>
    </TabsContent>
  );
}

function CollapsibleCard({ icon: Icon, iconColor, title, count, defaultOpen = true, children }: { icon: any; iconColor?: string; title: string; count: number; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="bg-slate-50/50">
      <CardHeader className="pb-2 cursor-pointer select-none" onClick={() => setOpen(!open)}>
        <CardTitle className="text-sm flex items-center gap-2">
          <Icon className={`w-4 h-4 ${iconColor || "text-blue-600"}`} />
          {title}
          <span className="text-xs text-slate-400 font-normal">({count})</span>
          <ChevronDown className={`w-4 h-4 text-slate-400 ml-auto transition-transform ${open ? "rotate-0" : "-rotate-90"}`} />
        </CardTitle>
      </CardHeader>
      {open && <CardContent>{children}</CardContent>}
    </Card>
  );
}

function MedicationSourceBadge({ source }: { source?: string }) {
  if (source === "clinical_network") return <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">Clinical Network</Badge>;
  if (source === "manual") return <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-500 border-slate-200">Manual</Badge>;
  return <span className="text-xs text-slate-400">{source || "—"}</span>;
}

function MedicationStatusBadge({ status }: { status?: string }) {
  if (status === "active") return <Badge className="text-[10px] bg-green-100 text-green-700 border-green-300 hover:bg-green-100">Active</Badge>;
  if (status === "inactive" || status === "stopped" || status === "cancelled") return <Badge variant="outline" className="text-[10px] bg-red-50 text-red-600 border-red-200">Inactive</Badge>;
  return <Badge variant="outline" className="text-[10px]">{status || "—"}</Badge>;
}

function MedicationsTable({ medications }: { medications: any[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-slate-100/50">
            <th className="text-left py-2 px-3 font-medium text-xs">Medication</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Dosage</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Frequency</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Route</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Prescriber</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Start</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Source</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Status</th>
            <th className="text-left py-2 px-3 font-medium text-xs">Reason</th>
          </tr>
        </thead>
        <tbody>
          {medications.map((m: any) => (
            <tr key={m.id} className="border-b hover:bg-white">
              <td className="py-2 px-3 font-medium">{m.name}</td>
              <td className="py-2 px-3 text-slate-500">{m.dosage || "—"}</td>
              <td className="py-2 px-3 text-slate-500">{m.frequency || "—"}</td>
              <td className="py-2 px-3 text-slate-500">{m.route || "—"}</td>
              <td className="py-2 px-3 text-slate-500">{m.prescribedBy || "—"}</td>
              <td className="py-2 px-3 text-slate-500">{m.startDate || "—"}</td>
              <td className="py-2 px-3"><MedicationSourceBadge source={m.source} /></td>
              <td className="py-2 px-3"><MedicationStatusBadge status={m.status} /></td>
              <td className="py-2 px-3 text-slate-500">{m.reasonTaken || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SummaryOfCareTab({ conditions, medications, allergies, vitals, enrollments }: any) {
  const activePrograms = enrollments?.filter((e: any) => e.status === "enrolled").map((e: any) => e.programType) || [];

  return (
    <TabsContent value="summary-of-care" className="mt-4 space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <CollapsibleCard icon={Activity} title="Active Conditions" count={conditions?.length || 0}>
          {conditions?.length > 0 ? (
            <div className="space-y-1.5">
              {conditions.map((c: any) => (
                <div key={c.id} className="bg-white rounded-lg border px-3 py-2 text-sm">
                  <div className="flex items-center justify-between">
                    <p className="font-medium">{c.description || c.name}</p>
                    <Badge variant="outline" className={`text-[10px] ${c.status === "active" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-500 border-slate-200"}`}>
                      {c.status === "active" ? "Managing" : "Unmanaged"}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    {c.icdCode && <span className="text-xs text-slate-400">{c.icdCode}</span>}
                    {activePrograms.length > 0 && activePrograms.map((prog: string) => (
                      <span key={prog} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">{prog}</span>
                    ))}
                    {c.isCurrent ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-50 text-green-700 border border-green-200">Current</span> : null}
                    {c.isPatientReported ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">Patient Reported</span> : null}
                    {c.isAssessment ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">Assessment</span> : null}
                  </div>
                </div>
              ))}
            </div>
          ) : <EmptyState message="No conditions recorded" />}
        </CollapsibleCard>

        <CollapsibleCard icon={AlertTriangle} iconColor="text-amber-600" title="Allergies" count={allergies?.length || 0}>
          {allergies?.length > 0 ? (
            <div className="space-y-1.5">
              {allergies.map((a: any) => (
                <div key={a.id} className="bg-white rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                  <div>
                    <span className="font-medium">{a.allergen}</span>
                    {a.reaction && <span className="text-xs text-slate-400 ml-2">({a.reaction})</span>}
                  </div>
                  {a.severity && (
                    <SeverityBadge severity={a.severity} />
                  )}
                </div>
              ))}
            </div>
          ) : <EmptyState message="No allergies recorded" />}
        </CollapsibleCard>
      </div>

      <CollapsibleCard icon={Pill} title="Current Medications" count={medications?.length || 0}>
        {medications?.length > 0 ? (
          <MedicationsTable medications={medications} />
        ) : <EmptyState message="No medications recorded" />}
      </CollapsibleCard>

      <CollapsibleCard icon={Thermometer} title="Recent Vitals" count={vitals?.length || 0}>
        {vitals?.length > 0 ? (
          <RecentVitalsDisplay vitals={vitals} />
        ) : <EmptyState message="No vitals recorded" />}
      </CollapsibleCard>
    </TabsContent>
  );
}

function CareManagementTab({ carePlans, statusBadge, setSelectedCarePlan, conditions, vitals, timeLogs, encounters, enrollments, carePlanNotes, clinicalImpressions, patient }: any) {
  const [cmSubTab, setCmSubTab] = useState("problems");
  const [expandedConditions, setExpandedConditions] = useState<Record<string, boolean>>({});
  const { toast } = useToast();
  const [creatingGapTask, setCreatingGapTask] = useState<string | null>(null);

  const createGapTaskMut = useMutation({
    mutationFn: async (gap: MIPSCareGap) => {
      setCreatingGapTask(gap.measureId);
      const res = await adminFetch("/api/clinical/tasks", {
        method: "POST",
        body: JSON.stringify({
          patientId: patient?.id,
          title: `[Care Gap] ${gap.title}`,
          description: `Measure: ${gap.measureId}\nFrequency: ${gap.frequency}\n\nRecommended Actions:\n${gap.actions.map((a: string) => `• ${a}`).join("\n")}`,
          priority: "high",
          source: "care_gap",
          careGapMeasureId: gap.measureId,
          createdBy: 1,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (_, gap) => {
      toast({ title: "Task created", description: `Task created for: ${gap.title}` });
      setCreatingGapTask(null);
    },
    onError: (e: Error) => {
      toast({ title: "Error", description: e.message, variant: "destructive" });
      setCreatingGapTask(null);
    },
  });

  const allItems = useMemo(() => {
    if (!carePlans?.length) return [];
    return carePlans.flatMap((cp: any) => (cp.items || []).map((item: any) => ({ ...item, carePlanTitle: cp.title, carePlanStatus: cp.status })));
  }, [carePlans]);

  const allGoals = useMemo(() => allItems.filter((i: any) => i.itemType === "goal"), [allItems]);
  const allBarriers = useMemo(() => allItems.filter((i: any) => i.itemType === "barrier"), [allItems]);
  const allInterventions = useMemo(() => allItems.filter((i: any) => i.itemType === "intervention"), [allItems]);

  const groupedByCondition = useMemo(() => {
    const groups: Record<string, any[]> = {};
    allItems.forEach((item: any) => {
      const key = item.conditionName || "Uncategorized";
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    });
    return groups;
  }, [allItems]);

  const conditionNames = Object.keys(groupedByCondition).sort((a, b) => {
    if (a === "Uncategorized") return 1;
    if (b === "Uncategorized") return -1;
    return a.localeCompare(b);
  });

  const getStatusLabel = (status: string) => {
    const map: Record<string, { label: string; cls: string }> = {
      "completed": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "achieved": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "met": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "closed:met": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "active": { label: "Active", cls: "bg-blue-50 text-blue-700 border-blue-200" },
      "in-progress": { label: "In Progress", cls: "bg-amber-50 text-amber-700 border-amber-200" },
      "in_progress": { label: "In Progress", cls: "bg-amber-50 text-amber-700 border-amber-200" },
      "ongoing": { label: "Ongoing", cls: "bg-purple-50 text-purple-700 border-purple-200" },
      "pending": { label: "Pending", cls: "bg-slate-50 text-slate-600 border-slate-200" },
    };
    return map[status?.toLowerCase()] || { label: status || "Active", cls: "bg-blue-50 text-blue-700 border-blue-200" };
  };

  const getInterventionStatusLabel = (status: string) => {
    const s = status?.toLowerCase();
    if (s === "pending") return { label: "Pending", cls: "text-slate-600" };
    if (s === "in-progress" || s === "in_progress" || s === "active") return { label: "In Progress", cls: "text-amber-600" };
    if (s === "completed" || s === "achieved" || s === "met" || s === "closed:met" || s === "resolved") return { label: "Resolved", cls: "text-green-600" };
    return { label: status || "Pending", cls: "text-slate-600" };
  };

  const countByStatus = (items: any[]) => {
    let pending = 0, inProgress = 0, achieved = 0;
    items.forEach((i: any) => {
      const s = i.status?.toLowerCase();
      if (s === "completed" || s === "achieved" || s === "met" || s === "closed:met" || s === "resolved") achieved++;
      else if (s === "in-progress" || s === "in_progress" || s === "active" || s === "ongoing") inProgress++;
      else pending++;
    });
    return { pending, inProgress, achieved };
  };

  const formatMinutes = (mins: number) => {
    const m = Math.floor(mins);
    const s = Math.round((mins - m) * 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const patientAge = useMemo(() => {
    if (!patient?.dateOfBirth) return 0;
    const dob = new Date(patient.dateOfBirth);
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age--;
    return age;
  }, [patient?.dateOfBirth]);

  const patientConditionNames = useMemo(() => {
    if (!conditions?.length) return [];
    return conditions
      .filter((c: any) => {
        const status = c.status?.toLowerCase() || c.clinicalStatus?.toLowerCase() || "";
        return !["resolved", "inactive", "remission", "recurrence"].includes(status);
      })
      .map((c: any) => c.name || c.conditionName || "")
      .filter(Boolean);
  }, [conditions]);

  const applicableCareGaps = useMemo(() => {
    return getApplicableCareGapsUtil(patientConditionNames, patientAge, patient?.gender);
  }, [patientConditionNames, patientAge, patient?.gender]);

  const subtabs = [
    { value: "problems", label: "Problems" },
    { value: "goals", label: `Goals (${allGoals.length})` },
    { value: "barriers", label: `Barriers (${allBarriers.length})` },
    { value: "interventions", label: `Interventions (${allInterventions.length})` },
    { value: "care-gaps", label: `Care Gaps (${applicableCareGaps.length})` },
    { value: "clinical-review", label: "Clinical Review" },
    { value: "provider-review", label: "Provider Review" },
    { value: "patient-vitals", label: "Patient Vitals" },
    { value: "cm-time-logs", label: "Time Logs" },
    { value: "notes", label: "Notes" },
  ];

  return (
    <TabsContent value="care-management" className="mt-4 space-y-4">
      <div className="border rounded-lg bg-white p-1">
        <div className="grid grid-cols-10 gap-0">
          {subtabs.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setCmSubTab(tab.value)}
              className={`py-1.5 text-xs font-medium whitespace-nowrap rounded transition-colors text-center ${
                cmSubTab === tab.value
                  ? "bg-blue-50 text-blue-700 border border-blue-300"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {cmSubTab === "problems" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-700">Problems</h3>
              {carePlans?.length > 0 && (
                <div className="flex items-center gap-1.5">
                  {carePlans.map((cp: any) => (
                    <Button key={cp.id} variant="outline" size="sm" className="text-xs border-blue-200 hover:bg-blue-50 h-7" onClick={() => setSelectedCarePlan(cp)}>
                      <Eye className="w-3 h-3 mr-1" /> {cp.title}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {(conditions?.length > 0 || conditionNames.length > 0) ? (() => {
            const problemList: { name: string; onsetDate?: string; icdCode?: string; status?: string; isCurrent?: number; isPatientReported?: number; isAssessment?: number }[] = [];
            const seen = new Set<string>();
            conditions?.forEach((c: any) => {
              const name = c.description || c.name || "Unknown";
              if (!seen.has(name)) {
                seen.add(name);
                problemList.push({ name, onsetDate: c.onsetDate, icdCode: c.icdCode, status: c.status, isCurrent: c.isCurrent, isPatientReported: c.isPatientReported, isAssessment: c.isAssessment });
              }
            });
            conditionNames.forEach((cn) => {
              if (!seen.has(cn)) {
                seen.add(cn);
                problemList.push({ name: cn });
              }
            });
            const activePrograms = enrollments?.filter((e: any) => e.status === "enrolled").map((e: any) => e.programType?.toUpperCase()).filter(Boolean) || [];
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {problemList.map((prob) => {
                  const items = groupedByCondition[prob.name] || [];
                  const goals = items.filter((i: any) => i.itemType === "goal");
                  const interventions = items.filter((i: any) => i.itemType === "intervention");
                  const goalStats = countByStatus(goals);
                  const intStats = countByStatus(interventions);
                  const isManaging = prob.status === "active";

                  return (
                    <Card key={prob.name} className="border-slate-200">
                      <CardContent className="pt-4 pb-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            {isManaging && <Badge className="bg-green-100 text-green-800 border-green-300 text-[10px]">Managing</Badge>}
                            {!isManaging && <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-200 text-[10px]">{prob.status || "Active"}</Badge>}
                            {activePrograms.map((p: string) => (
                              <Badge key={p} className="bg-rose-100 text-rose-800 border-rose-300 text-[10px]">{p}</Badge>
                            ))}
                            <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 text-[10px]">Condition</Badge>
                            {prob.isCurrent ? <Badge className="bg-green-50 text-green-700 border-green-200 text-[10px]">Current</Badge> : null}
                            {prob.isPatientReported ? <Badge className="bg-purple-50 text-purple-700 border-purple-200 text-[10px]">Patient Reported</Badge> : null}
                            {prob.isAssessment ? <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-[10px]">Assessment</Badge> : null}
                          </div>
                        </div>
                        <h4 className="text-sm font-semibold text-slate-800">{prob.name}</h4>
                        <div className="text-[11px] text-slate-400 space-y-0.5">
                          {prob.onsetDate && <p>Created from Condition - {prob.onsetDate}</p>}
                          {prob.icdCode && <p>ICD-10: {prob.icdCode}</p>}
                        </div>
                        <div className="space-y-2 pt-1">
                          <div>
                            <p className="text-xs font-semibold text-slate-600 mb-1">Goals</p>
                            <div className="flex items-center gap-6 text-xs">
                              <span><span className="font-bold text-slate-500">{goalStats.pending}</span> <span className="text-slate-400">Pending</span></span>
                              <span><span className="font-bold text-blue-600">{goalStats.inProgress}</span> <span className="text-blue-500">In Progress</span></span>
                              <span><span className="font-bold text-green-600">{goalStats.achieved}</span> <span className="text-green-500">Achieved</span></span>
                            </div>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-slate-600 mb-1">Interventions</p>
                            <div className="flex items-center gap-6 text-xs">
                              <span><span className="font-bold text-slate-500">{intStats.pending}</span> <span className="text-slate-400">Pending</span></span>
                              <span><span className="font-bold text-blue-600">{intStats.inProgress}</span> <span className="text-blue-500">In Progress</span></span>
                              <span><span className="font-bold text-green-600">{intStats.achieved}</span> <span className="text-green-500">Resolved</span></span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                );
              })}
            </div>
            );
          })() : (
            <Card className="bg-slate-50/50">
              <CardContent className="pt-6"><EmptyState message="No problems — run a TC sync to pull care plan data" /></CardContent>
            </Card>
          )}
        </div>
      )}

      {cmSubTab === "goals" && (
        <div className="space-y-3">
          {allGoals.length > 0 ? (
            <Card className="bg-slate-50/50">
              <CardContent className="pt-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-slate-100/50">
                        <th className="text-left py-2 px-3 font-medium">Description</th>
                        <th className="text-left py-2 px-3 font-medium">Condition</th>
                        <th className="text-left py-2 px-3 font-medium">Target Date</th>
                        <th className="text-left py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allGoals.map((item: any) => {
                        const st = getStatusLabel(item.status);
                        return (
                          <tr key={item.id} className="border-b hover:bg-white">
                            <td className="py-2 px-3">{item.description}</td>
                            <td className="py-2 px-3 text-slate-500">{item.conditionName || "—"}</td>
                            <td className="py-2 px-3 text-slate-500">{item.targetDate || "—"}</td>
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="bg-slate-50/50"><CardContent className="pt-6"><EmptyState message="No goals recorded" /></CardContent></Card>
          )}
        </div>
      )}

      {cmSubTab === "barriers" && (
        <div className="space-y-3">
          {allBarriers.length > 0 ? (
            <Card className="bg-slate-50/50">
              <CardContent className="pt-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-slate-100/50">
                        <th className="text-left py-2 px-3 font-medium">Description</th>
                        <th className="text-left py-2 px-3 font-medium">Condition</th>
                        <th className="text-left py-2 px-3 font-medium">Target Date</th>
                        <th className="text-left py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allBarriers.map((item: any) => {
                        const st = getStatusLabel(item.status);
                        return (
                          <tr key={item.id} className="border-b hover:bg-white">
                            <td className="py-2 px-3">{item.description}</td>
                            <td className="py-2 px-3 text-slate-500">{item.conditionName || "—"}</td>
                            <td className="py-2 px-3 text-slate-500">{item.targetDate || "—"}</td>
                            <td className="py-2 px-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="bg-slate-50/50"><CardContent className="pt-6"><EmptyState message="No barriers recorded" /></CardContent></Card>
          )}
        </div>
      )}

      {cmSubTab === "interventions" && (
        <div className="space-y-3">
          {allInterventions.length > 0 ? (
            <Card className="bg-slate-50/50">
              <CardContent className="pt-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-slate-100/50">
                        <th className="text-left py-2 px-3 font-medium">Description</th>
                        <th className="text-left py-2 px-3 font-medium">Condition</th>
                        <th className="text-left py-2 px-3 font-medium">Target Date</th>
                        <th className="text-left py-2 px-3 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allInterventions.map((item: any) => {
                        const st = getInterventionStatusLabel(item.status);
                        return (
                          <tr key={item.id} className="border-b hover:bg-white">
                            <td className="py-2 px-3">{item.description}</td>
                            <td className="py-2 px-3 text-slate-500">{item.conditionName || "—"}</td>
                            <td className="py-2 px-3 text-slate-500">{item.targetDate || "—"}</td>
                            <td className="py-2 px-3">
                              <span className={`text-xs font-medium ${st.cls}`}>{st.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="bg-slate-50/50"><CardContent className="pt-6"><EmptyState message="No interventions recorded" /></CardContent></Card>
          )}
        </div>
      )}

      {cmSubTab === "clinical-review" && (() => {
        const ccmImpressions = clinicalImpressions?.filter((ci: any) => ci.program === "CCM") || [];
        const ccmNotes = carePlanNotes?.filter((n: any) => n.program?.toUpperCase() === "CCM") || [];
        const groupedByCondition: Record<string, any[]> = {};
        ccmImpressions.forEach((ci: any) => {
          const condName = ci.description || ci.problemRef || "General";
          if (!groupedByCondition[condName]) groupedByCondition[condName] = [];
          groupedByCondition[condName].push(ci);
        });
        const conditionGoals: Record<string, any[]> = {};
        allItems.forEach((item: any) => {
          if (item.itemType !== "goal") return;
          const key = item.conditionName || "General";
          if (!conditionGoals[key]) conditionGoals[key] = [];
          conditionGoals[key].push(item);
        });
        const allConditionNames = Array.from(new Set([...Object.keys(groupedByCondition), ...Object.keys(conditionGoals)])).sort((a, b) => {
          if (a === "General") return 1;
          if (b === "General") return -1;
          return a.localeCompare(b);
        });
        const isExpanded = (name: string) => expandedConditions[name] !== false;
        const toggleCondition = (name: string) => setExpandedConditions(prev => ({ ...prev, [name]: prev[name] === false ? true : false }));
        const expandAll = () => { const next: Record<string, boolean> = { "__goals__": true }; allConditionNames.forEach(c => { next[c] = true; }); setExpandedConditions(next); };
        const collapseAll = () => { const next: Record<string, boolean> = { "__goals__": false }; allConditionNames.forEach(c => { next[c] = false; }); setExpandedConditions(next); };

        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-3">
              <Card>
                <CardContent className="pt-4 pb-4">
                  <h3 className="text-sm font-semibold text-slate-800 mb-1">Patient Centered Care Plan</h3>
                  <p className="text-[11px] text-slate-400 mb-3">Any changes to the information can be applied through an update to the Assessments and the Care Plan.</p>
                  {ccmImpressions.length > 0 && (() => {
                    const sorted = [...ccmImpressions].sort((a: any, b: any) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());
                    const first = sorted[0];
                    const last = sorted[sorted.length - 1];
                    return (
                      <div className="text-xs space-y-0.5 mb-3">
                        <p className="text-rose-600 font-medium">Assessment Started: {first?.date ? new Date(first.date).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }) : "—"}</p>
                        <p className="text-rose-600 font-medium">Assessment Completed: {last?.date ? `${new Date(last.date).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" })} ${new Date(last.date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })}` : "—"}</p>
                      </div>
                    );
                  })()}
                  <div className="flex items-center gap-2 mb-3">
                    <button onClick={expandAll} className="text-xs text-blue-600 hover:underline">Expand All</button>
                    <span className="text-slate-300">|</span>
                    <button onClick={collapseAll} className="text-xs text-blue-600 hover:underline">Collapse All</button>
                  </div>

                  {allConditionNames.length > 0 ? (
                    <div className="space-y-3">
                      <div className="border rounded-lg overflow-hidden">
                        <div className="bg-slate-50 border-b px-3 py-2 flex items-center justify-between cursor-pointer" onClick={() => toggleCondition("__goals__")}>
                          <h4 className="text-sm font-semibold text-slate-700">Goals</h4>
                          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded("__goals__") ? "rotate-0" : "-rotate-90"}`} />
                        </div>
                        {isExpanded("__goals__") && (
                          <div className="p-3 space-y-3">
                            {allConditionNames.map(condName => {
                              const goals = conditionGoals[condName] || [];
                              const impressionsForCond = groupedByCondition[condName] || [];
                              const hasContent = goals.length > 0 || impressionsForCond.length > 0;
                              if (!hasContent && !groupedByCondition[condName]) return null;
                              return (
                                <div key={condName}>
                                  <div className="flex items-center gap-2 cursor-pointer mb-1" onClick={() => toggleCondition(condName)}>
                                    <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${isExpanded(condName) ? "rotate-0" : "-rotate-90"}`} />
                                    <span className="inline-block px-2 py-0.5 bg-slate-800 text-white text-[11px] font-medium rounded">{condName}</span>
                                  </div>
                                  {isExpanded(condName) && (
                                    <div className="pl-6">
                                      {goals.length > 0 ? (
                                        <ul className="list-disc list-inside space-y-0.5">
                                          {goals.map((g: any) => (
                                            <li key={g.id} className="text-xs text-slate-600">{g.description}</li>
                                          ))}
                                        </ul>
                                      ) : (
                                        <p className="text-xs text-slate-400 italic">No goals recorded for this condition</p>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-center py-4">
                      <p className="text-xs text-slate-400">No clinical review data available. Run a TC sync to pull care plan data.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-3">
              <Card>
                <CardContent className="pt-4 pb-4">
                  <h3 className="text-sm font-semibold text-slate-800 mb-3">Patient Centered Care Plan Updates</h3>
                  {ccmNotes.length > 0 ? (
                    <div className="space-y-3 max-h-[500px] overflow-y-auto">
                      {ccmNotes.map((note: any, idx: number) => (
                        <div key={note.id || idx} className="border rounded-lg p-3 bg-white">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] text-slate-400">
                              {note.noteDate ? new Date(note.noteDate).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }) + " " + new Date(note.noteDate).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }) : "—"}
                            </span>
                            {note.authorName && <span className="text-[11px] text-slate-500">{note.authorName}</span>}
                          </div>
                          <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">{note.noteText}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-4">
                      <p className="text-xs text-slate-400">No care plan updates available.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        );
      })()}

      {cmSubTab === "provider-review" && (() => {
        const providerImpressions = clinicalImpressions?.filter((ci: any) => !ci.program || ci.program !== "CCM") || [];
        const rpmNotes = carePlanNotes?.filter((n: any) => n.program?.toUpperCase() === "RPM") || [];
        const allProviderNotes = [...(carePlanNotes || [])];

        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <Card>
                <CardContent className="pt-4 pb-4">
                  <h3 className="text-sm font-semibold text-slate-800 mb-3">Provider Review</h3>
                  {providerImpressions.length > 0 ? (
                    <div className="space-y-2">
                      {providerImpressions.map((ci: any) => (
                        <div key={ci.id} className="border rounded-lg p-3 bg-white">
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-slate-700">{ci.description || ci.problemRef || "Review"}</span>
                              {ci.program && <Badge variant="outline" className="text-[10px]">{ci.program}</Badge>}
                              {ci.status && <Badge variant="outline" className={`text-[10px] ${ci.status === "in-progress" ? "bg-amber-50 text-amber-700 border-amber-200" : ci.status === "completed" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-600 border-slate-200"}`}>{ci.status}</Badge>}
                            </div>
                            <span className="text-[11px] text-slate-400">{ci.date ? new Date(ci.date).toLocaleDateString() : "—"}</span>
                          </div>
                          {ci.notes && <p className="text-xs text-slate-500 mt-1">{ci.notes}</p>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6">
                      <UserCheck className="w-6 h-6 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs text-slate-400">No provider review data available yet.</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
            <div>
              <Card>
                <CardContent className="pt-4 pb-4">
                  <h3 className="text-sm font-semibold text-slate-800 mb-3">RPM Notes</h3>
                  {rpmNotes.length > 0 ? (
                    <div className="space-y-2 max-h-[400px] overflow-y-auto">
                      {rpmNotes.map((note: any, idx: number) => (
                        <div key={note.id || idx} className="border rounded-lg p-3 bg-white">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[11px] text-slate-400">
                              {note.noteDate ? new Date(note.noteDate).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }) : "—"}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 whitespace-pre-wrap">{note.noteText}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 text-center py-4">No RPM notes available.</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        );
      })()}

      {cmSubTab === "patient-vitals" && (
        <div className="space-y-4">
          {vitals?.length > 0 ? (() => {
            const vitalGroups: Record<string, any[]> = {};
            vitals.forEach((v: any) => {
              const t = v.vitalType || "Other";
              if (!vitalGroups[t]) vitalGroups[t] = [];
              vitalGroups[t].push(v);
            });
            Object.keys(vitalGroups).forEach((k) => {
              vitalGroups[k].sort((a: any, b: any) => new Date(b.recordedAt || 0).getTime() - new Date(a.recordedAt || 0).getTime());
            });
            const displayOrder = ["Body Weight", "BMI", "Blood Pressure", "Blood Glucose"];
            const sortedTypes = [
              ...displayOrder.filter((t) => vitalGroups[t]),
              ...Object.keys(vitalGroups).filter((t) => !displayOrder.includes(t)).sort(),
            ];
            const unitMap: Record<string, string> = {
              "Body Weight": "lb", "BMI": "kg/m2", "Blood Pressure": "mmHg", "Blood Glucose": "mg/dL",
            };
            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sortedTypes.map((vitalType) => {
                  const entries = vitalGroups[vitalType];
                  const recent5 = entries.slice(0, 5);
                  const unit = entries[0]?.unit || unitMap[vitalType] || "";
                  const isBP = vitalType === "Blood Pressure";
                  const numericValues = recent5.map((v: any) => {
                    if (isBP) {
                      const parts = String(v.value).split("/");
                      return parseFloat(parts[0]) || 0;
                    }
                    return parseFloat(v.value) || 0;
                  }).filter((n: number) => n > 0);
                  const avg = numericValues.length > 0 ? (numericValues.reduce((a: number, b: number) => a + b, 0) / numericValues.length) : 0;
                  const chartData = [...recent5].reverse().map((v: any) => {
                    const d = new Date(v.recordedAt);
                    const label = `${d.toLocaleDateString("en-US", { day: "2-digit", month: "short" })}`;
                    if (isBP) {
                      const parts = String(v.value).split("/");
                      return { date: label, systolic: parseFloat(parts[0]) || 0, diastolic: parseFloat(parts[1]) || 0 };
                    }
                    return { date: label, value: parseFloat(v.value) || 0 };
                  });

                  return (
                    <Card key={vitalType} className="border-slate-200">
                      <CardHeader className="pb-2 pt-4 px-4">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-sm font-bold text-slate-800">{vitalType}</CardTitle>
                          <Badge variant="outline" className="text-[10px] bg-teal-50 text-teal-700 border-teal-300 cursor-pointer">Details</Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="px-4 pb-4">
                        <div className="flex gap-4">
                          <div className="flex-1 min-w-0">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="border-b">
                                  <th className="text-left py-1.5 pr-2 font-semibold text-slate-600">Date Recorded</th>
                                  <th className="text-left py-1.5 font-semibold text-slate-600">Value ({unit})</th>
                                </tr>
                              </thead>
                              <tbody>
                                {recent5.map((v: any, idx: number) => (
                                  <tr key={v.id || idx} className="border-b border-slate-100">
                                    <td className="py-1.5 pr-2 text-slate-500">
                                      {v.recordedAt ? new Date(v.recordedAt).toLocaleString("en-US", { month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "—"}
                                    </td>
                                    <td className="py-1.5 text-teal-600 font-medium">
                                      <span className="flex items-center gap-1.5">
                                        {v.value ?? "—"}
                                        {v.source === "manual" && (
                                          <span className="text-[9px] bg-purple-50 text-purple-700 px-1 py-0 rounded border border-purple-200 font-medium">Manual</span>
                                        )}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {avg > 0 && (
                              <p className="text-xs text-slate-500 mt-2">
                                Average for last {numericValues.length}: <span className="font-bold text-slate-700">{avg.toFixed(1)}</span>
                              </p>
                            )}
                          </div>
                          {chartData.length >= 2 && (
                            <div className="w-[180px] h-[120px] shrink-0">
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={chartData} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                                  <XAxis dataKey="date" tick={{ fontSize: 9 }} interval={0} />
                                  <YAxis tick={{ fontSize: 9 }} width={35} domain={["auto", "auto"]} />
                                  <Tooltip contentStyle={{ fontSize: 11 }} />
                                  {isBP ? (
                                    <>
                                      <Line type="monotone" dataKey="systolic" stroke="#ef4444" strokeWidth={2} dot={{ r: 3 }} name="Systolic" />
                                      <Line type="monotone" dataKey="diastolic" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} name="Diastolic" />
                                    </>
                                  ) : (
                                    <Line type="monotone" dataKey="value" stroke="#14b8a6" strokeWidth={2} dot={{ r: 3 }} />
                                  )}
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            );
          })() : (
            <Card className="bg-slate-50/50"><CardContent className="pt-6"><EmptyState message="No vitals recorded" /></CardContent></Card>
          )}
        </div>
      )}

      {cmSubTab === "cm-time-logs" && (
        <div className="space-y-4">
          {timeLogs?.length > 0 ? (() => {
            const grouped: Record<string, any[]> = {};
            timeLogs.forEach((log: any) => {
              const key = log.month && log.year ? `${log.month} ${log.year}` : "Unknown";
              if (!grouped[key]) grouped[key] = [];
              grouped[key].push(log);
            });
            const totalMinutes = timeLogs.reduce((sum: number, l: any) => sum + (l.minutes || 0), 0);
            return (
              <Card className="bg-slate-50/50">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Clock className="w-4 h-4 text-blue-600" /> Time Logs
                      <span className="text-xs text-slate-400 font-normal">({timeLogs.length} entries)</span>
                    </CardTitle>
                    <div className="text-sm font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded px-3 py-1">
                      Total: {formatMinutes(totalMinutes)}
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    {Object.entries(grouped).map(([monthKey, logs]) => {
                      const monthTotal = (logs as any[]).reduce((sum: number, l: any) => sum + (l.minutes || 0), 0);
                      return (
                        <div key={monthKey}>
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="text-xs font-semibold text-slate-600 uppercase">{monthKey}</h4>
                            <span className="text-xs font-semibold text-blue-700">{formatMinutes(monthTotal)} care time</span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b bg-slate-100/50">
                                  <th className="text-left py-2 px-3 font-medium">Category</th>
                                  <th className="text-left py-2 px-3 font-medium">Description</th>
                                  <th className="text-left py-2 px-3 font-medium">Logged By</th>
                                  <th className="text-left py-2 px-3 font-medium">Performed By</th>
                                  <th className="text-left py-2 px-3 font-medium">Date</th>
                                  <th className="text-right py-2 px-3 font-medium">Time</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(logs as any[]).map((log: any) => (
                                  <tr key={log.id} className="border-b hover:bg-white">
                                    <td className="py-2 px-3">
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">{log.programType || "—"}</span>
                                    </td>
                                    <td className="py-2 px-3 text-slate-600">{log.description || "—"}</td>
                                    <td className="py-2 px-3">{log.loggedByName || log.staffName || "—"}</td>
                                    <td className="py-2 px-3">{log.staffName || "—"}</td>
                                    <td className="py-2 px-3 text-slate-500">{log.logDate ? new Date(log.logDate).toLocaleDateString() : "—"}</td>
                                    <td className="py-2 px-3 font-semibold text-right">{formatMinutes(log.minutes || 0)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            );
          })() : (
            <Card className="bg-slate-50/50"><CardContent className="pt-6"><EmptyState message="No time logs recorded" /></CardContent></Card>
          )}
        </div>
      )}

      {cmSubTab === "care-gaps" && (() => {
        const categorized = categorizeCareGaps(applicableCareGaps);
        const conditionSpecific = applicableCareGaps.filter((g: MIPSCareGap) => !g.conditions.includes("*"));
        const universal = applicableCareGaps.filter((g: MIPSCareGap) => g.conditions.includes("*"));

        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-700">MIPS Care Gap Analysis</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {applicableCareGaps.length} applicable measures for {patient?.firstName} {patient?.lastName} (Age {patientAge}, {patient?.gender || "Unknown"})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-200">
                  {conditionSpecific.length} Condition-Specific
                </Badge>
                <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">
                  {universal.length} Universal
                </Badge>
              </div>
            </div>

            {patientConditionNames.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <span className="text-xs text-slate-500 py-0.5">Active Conditions:</span>
                {patientConditionNames.map((name: string, i: number) => (
                  <Badge key={i} variant="outline" className="text-[10px] bg-slate-50 text-slate-600 border-slate-200">
                    {name}
                  </Badge>
                ))}
              </div>
            )}

            {Object.entries(categorized).map(([category, gaps]) => {
              if (gaps.length === 0) return null;
              const catInfo = CATEGORY_LABELS[category];
              return (
                <Card key={category} className={`border ${catInfo.borderColor}`}>
                  <CardHeader className={`pb-2 pt-3 px-4 ${catInfo.bgColor}`}>
                    <div className="flex items-center justify-between">
                      <h4 className={`text-xs font-semibold ${catInfo.color}`}>
                        {catInfo.label}
                      </h4>
                      <Badge variant="outline" className={`text-[10px] ${catInfo.color} ${catInfo.bgColor} ${catInfo.borderColor}`}>
                        {gaps.length} {gaps.length === 1 ? "measure" : "measures"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-2 pb-3 px-4 space-y-2">
                    {gaps.map((gap: MIPSCareGap) => {
                      const isUniversal = gap.conditions.includes("*");
                      const matchedConditions = isUniversal
                        ? []
                        : patientConditionNames.filter((pc: string) =>
                            gap.conditions.some((gc: string) =>
                              pc.toLowerCase().includes(gc.toLowerCase()) || gc.toLowerCase().includes(pc.toLowerCase())
                            )
                          );
                      return (
                        <div key={gap.measureId} className="border rounded-lg p-3 bg-white hover:bg-slate-50/50 transition-colors">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">

                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-[10px] font-mono font-medium text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded">{gap.measureId}</span>
                                {gap.ageMin !== undefined && (
                                  <span className="text-[10px] text-slate-400">
                                    Ages {gap.ageMin}{gap.ageMax ? `–${gap.ageMax}` : "+"}
                                  </span>
                                )}
                                {gap.gender && (
                                  <span className="text-[10px] text-slate-400 capitalize">{gap.gender} only</span>
                                )}
                              </div>
                              <h5 className="text-xs font-semibold text-slate-800 leading-snug">{gap.title}</h5>
                              <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{gap.description}</p>

                              {matchedConditions.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  <span className="text-[10px] text-slate-400">Matched:</span>
                                  {matchedConditions.map((mc: string, i: number) => (
                                    <Badge key={i} variant="outline" className="text-[9px] bg-amber-50 text-amber-600 border-amber-200 py-0 h-4">
                                      {mc}
                                    </Badge>
                                  ))}
                                </div>
                              )}

                              <div className="mt-2 flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-slate-400" />
                                <span className="text-[10px] text-slate-500">{gap.frequency}</span>
                              </div>

                              <div className="mt-2">
                                <p className="text-[10px] font-medium text-slate-500 mb-1">Recommended Actions:</p>
                                <ul className="space-y-0.5">
                                  {gap.actions.map((action, i) => (
                                    <li key={i} className="flex items-start gap-1.5">
                                      <CheckCircle2 className="w-3 h-3 text-slate-300 mt-0.5 shrink-0" />
                                      <span className="text-[11px] text-slate-600">{action}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                            <div className="shrink-0">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] gap-1 whitespace-nowrap"
                                disabled={creatingGapTask === gap.measureId}
                                onClick={() => createGapTaskMut.mutate(gap)}
                              >
                                <Plus className="w-3 h-3" />
                                {creatingGapTask === gap.measureId ? "Creating..." : "Create Task"}
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}

            {applicableCareGaps.length === 0 && (
              <Card className="bg-green-50/50 border-green-200">
                <CardContent className="pt-6 text-center">
                  <CheckCircle2 className="w-8 h-8 text-green-400 mx-auto mb-2" />
                  <p className="text-sm text-green-700 font-medium">No care gaps identified</p>
                  <p className="text-xs text-green-600 mt-1">Based on patient age, gender, and conditions, no MIPS care gaps apply.</p>
                </CardContent>
              </Card>
            )}
          </div>
        );
      })()}

      {cmSubTab === "notes" && (() => {
        const allNotes = (carePlanNotes || []).sort((a: any, b: any) => {
          const da = a.noteDate ? new Date(a.noteDate).getTime() : 0;
          const db2 = b.noteDate ? new Date(b.noteDate).getTime() : 0;
          return db2 - da;
        });
        return allNotes.length > 0 ? (
          <div className="space-y-3">
            {allNotes.map((note: any, idx: number) => (
              <Card key={note.id || idx}>
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      {note.program && <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200">{note.program}</Badge>}
                      <span className="text-[11px] text-slate-400">
                        {note.noteDate ? new Date(note.noteDate).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" }) + " " + new Date(note.noteDate).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }) : "—"}
                      </span>
                    </div>
                    {note.authorName && <span className="text-[11px] text-slate-500 font-medium">{note.authorName}</span>}
                    {!note.authorName && note.authorRef && <span className="text-[11px] text-slate-400">{note.authorRef}</span>}
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-wrap leading-relaxed">{note.noteText}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="bg-slate-50/50">
            <CardContent className="pt-6">
              <div className="text-center space-y-2">
                <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm text-slate-500">No care plan notes available. Run a TC sync to pull notes.</p>
              </div>
            </CardContent>
          </Card>
        );
      })()}
    </TabsContent>
  );
}

function CarePlanItemRow({ item, getStatusLabel }: { item: any; getStatusLabel: (s: string) => { label: string; cls: string } }) {
  const st = getStatusLabel(item.status);
  const isComplete = ["completed", "achieved", "closed:met"].includes(item.status?.toLowerCase());

  return (
    <div className={`rounded-lg border px-3 py-2 ${isComplete ? "bg-green-50/50 border-green-200" : "bg-white"}`}>
      <div className="flex items-start gap-2">
        {isComplete ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
        ) : (
          <CircleDot className="w-3.5 h-3.5 text-slate-300 mt-0.5 shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className={`text-sm ${isComplete ? "line-through text-slate-400" : "text-slate-700"}`}>{item.description}</p>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${st.cls}`}>{st.label}</span>
              {!isComplete && (
                <Button variant="ghost" size="sm" className="h-5 px-1.5 text-[10px] text-blue-600 hover:bg-blue-50">
                  Resolve
                </Button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {item.targetDate && (
              <span className="text-xs text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Target: {item.targetDate}
              </span>
            )}
            {item.completedAt && (
              <span className="text-xs text-green-600">Completed: {new Date(item.completedAt).toLocaleDateString()}</span>
            )}
          </div>
          {item.notes && <p className="text-xs text-slate-500 mt-1 italic">{item.notes}</p>}
        </div>
      </div>
    </div>
  );
}

function ClinicalDataTab({ conditions, medications, allergies, vitals, clinicalImpressions, patientId, practiceId, immunizations, labResults, screenings }: any) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [showAddVital, setShowAddVital] = useState(false);
  const [vitalType, setVitalType] = useState("");
  const [vitalValue, setVitalValue] = useState("");
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [vitalUnit, setVitalUnit] = useState("");
  const [vitalDate, setVitalDate] = useState(() => {
    const now = new Date();
    return now.toISOString().slice(0, 16);
  });
  const [vitalNotes, setVitalNotes] = useState("");
  const [vitalsOpen, setVitalsOpen] = useState(true);
  const [clinicalImpressionsOpen, setClinicalImpressionsOpen] = useState(true);

  const vitalTypeOptions = [
    { label: "Body Weight", unit: "lbs" },
    { label: "BMI", unit: "kg/m²" },
    { label: "Blood Glucose", unit: "mg/dL" },
    { label: "Blood Pressure", unit: "mmHg" },
    { label: "Body Height", unit: "in" },
    { label: "Body Temperature", unit: "°F" },
    { label: "Respiratory Rate", unit: "breaths/min" },
    { label: "Oxygen Saturation", unit: "%" },
    { label: "Pulse", unit: "bpm" },
    { label: "Other", unit: "" },
  ];

  const resetForm = () => {
    setVitalType("");
    setVitalValue("");
    setSystolic("");
    setDiastolic("");
    setVitalUnit("");
    setVitalNotes("");
    setVitalDate(new Date().toISOString().slice(0, 16));
    setShowAddVital(false);
  };

  const addVitalMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await adminFetch(`/api/admin/patients/${patientId}/vitals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to add vital");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/practices", practiceId, "patients", patientId, "detail"] });
      toast({ title: "Vital Added", description: "Manual vital entry saved successfully." });
      resetForm();
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to save vital entry.", variant: "destructive" });
    },
  });

  const deleteVitalMutation = useMutation({
    mutationFn: async (vitalId: number) => {
      const res = await adminFetch(`/api/admin/patients/${patientId}/vitals/${vitalId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete vital");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/practices", practiceId, "patients", patientId, "detail"] });
      toast({ title: "Vital Deleted", description: "Manual vital entry removed." });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to delete vital.", variant: "destructive" });
    },
  });

  const handleVitalTypeChange = (val: string) => {
    setVitalType(val);
    const opt = vitalTypeOptions.find((o) => o.label === val);
    setVitalUnit(opt?.unit || "");
    setVitalValue("");
    setSystolic("");
    setDiastolic("");
  };

  const handleSaveVital = () => {
    if (!vitalType) return;
    const isBP = vitalType === "Blood Pressure";
    const finalValue = isBP ? `${systolic} / ${diastolic}` : vitalValue;
    if (!finalValue.trim()) return;
    addVitalMutation.mutate({
      vitalType,
      value: finalValue,
      unit: vitalUnit || undefined,
      recordedAt: vitalDate ? new Date(vitalDate).toISOString() : undefined,
      notes: vitalNotes || undefined,
    });
  };

  const vitalsByType = useMemo(() => {
    if (!vitals?.length) return {};
    const groups: Record<string, any[]> = {};
    vitals.forEach((v: any) => {
      const t = v.vitalType || "Unknown";
      if (!groups[t]) groups[t] = [];
      groups[t].push(v);
    });
    Object.keys(groups).forEach((k) => {
      groups[k].sort((a: any, b: any) => new Date(a.recordedAt || 0).getTime() - new Date(b.recordedAt || 0).getTime());
    });
    return groups;
  }, [vitals]);

  const chartTypes = ["Blood Pressure", "Body Weight", "BMI", "Blood Glucose"];
  const chartableVitals = chartTypes.filter((t) => vitalsByType[t]?.length > 0);

  const sourceBadge = (v: any) => {
    if (v.source === "manual") return <span className="text-[10px] bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded border border-purple-200 font-medium">Manual</span>;
    if (v.source === "thoroughcare") return <span className="text-[10px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-200 font-medium">TC</span>;
    return <span className="text-[10px] bg-slate-50 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200 font-medium">{v.source || "—"}</span>;
  };

  return (
    <TabsContent value="clinical-data" className="mt-4 space-y-4">
      <CollapsibleCard icon={Activity} title="Conditions" count={conditions?.length || 0}>
        {conditions?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-100/50">
                  <th className="text-left py-2 px-3 font-medium">Description</th>
                  <th className="text-left py-2 px-3 font-medium">ICD-10</th>
                  <th className="text-left py-2 px-3 font-medium">Onset</th>
                  <th className="text-left py-2 px-3 font-medium">Status</th>
                  <th className="text-center py-2 px-3 font-medium">Current</th>
                  <th className="text-center py-2 px-3 font-medium">Patient Reported</th>
                  <th className="text-center py-2 px-3 font-medium">Assessment</th>
                </tr>
              </thead>
              <tbody>
                {conditions.map((c: any) => (
                  <tr key={c.id} className="border-b hover:bg-white">
                    <td className="py-2 px-3 font-medium">{c.description || c.name}</td>
                    <td className="py-2 px-3 text-slate-500">{c.icdCode || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{c.onsetDate || "—"}</td>
                    <td className="py-2 px-3">
                      <Badge variant="outline" className={`text-[10px] ${c.status === "active" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-500"}`}>
                        {c.status === "active" ? "Managing" : c.status || "Unknown"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-center">
                      {c.isCurrent ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-blue-500 text-white text-xs">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded border border-slate-300" />
                      )}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {c.isPatientReported ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-blue-500 text-white text-xs">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded border border-slate-300" />
                      )}
                    </td>
                    <td className="py-2 px-3 text-center">
                      {c.isAssessment ? (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-blue-500 text-white text-xs">✓</span>
                      ) : (
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded border border-slate-300" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState message="No conditions recorded" />}
      </CollapsibleCard>

      <CollapsibleCard icon={Pill} title="Medications" count={medications?.length || 0}>
        {medications?.length > 0 ? (
          <MedicationsTable medications={medications} />
        ) : <EmptyState message="No medications recorded" />}
      </CollapsibleCard>

      <CollapsibleCard icon={AlertTriangle} iconColor="text-amber-600" title="Allergies" count={allergies?.length || 0}>
        {allergies?.length > 0 ? (
          <div className="space-y-1.5">
            {allergies.map((a: any) => (
              <div key={a.id} className="bg-white rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                <div>
                  <span className="font-medium">{a.allergen}</span>
                  {a.reaction && <span className="text-xs text-slate-400 ml-2">({a.reaction})</span>}
                </div>
                {a.severity && <SeverityBadge severity={a.severity} />}
              </div>
            ))}
          </div>
        ) : <EmptyState message="No allergies recorded" />}
      </CollapsibleCard>

      <CollapsibleCard icon={FlaskConical} title="Lab Results" count={labResults?.length || 0} defaultOpen={false}>
        {labResults?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-100/50">
                  <th className="text-left py-2 px-3 font-medium text-xs">Test Name</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Category</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Date</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Status</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Conclusion</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Performer</th>
                </tr>
              </thead>
              <tbody>
                {labResults.map((l: any) => (
                  <tr key={l.id} className="border-b hover:bg-white">
                    <td className="py-2 px-3 font-medium">{l.name}</td>
                    <td className="py-2 px-3 text-slate-500">{l.category || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{l.date || "—"}</td>
                    <td className="py-2 px-3">
                      <Badge variant="outline" className={`text-[10px] ${l.status === "final" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-500"}`}>
                        {l.status || "—"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-slate-500">{l.conclusion || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{l.performer || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState message="No lab results recorded" />}
      </CollapsibleCard>

      <CollapsibleCard icon={Syringe} title="Immunizations" count={immunizations?.length || 0} defaultOpen={false}>
        {immunizations?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-100/50">
                  <th className="text-left py-2 px-3 font-medium text-xs">Vaccine</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Date</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Status</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Site</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Route</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Dose</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Performer</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Lot #</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Source</th>
                </tr>
              </thead>
              <tbody>
                {immunizations.map((im: any) => (
                  <tr key={im.id} className="border-b hover:bg-white">
                    <td className="py-2 px-3 font-medium">{im.name}</td>
                    <td className="py-2 px-3 text-slate-500">{im.date || "—"}</td>
                    <td className="py-2 px-3">
                      <Badge variant="outline" className={`text-[10px] ${im.status === "completed" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-500"}`}>
                        {im.status || "—"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-slate-500">{im.site || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{im.route || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{im.doseQuantity || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{im.performer || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{im.lotNumber || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{im.source || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState message="No immunizations recorded" />}
      </CollapsibleCard>

      <CollapsibleCard icon={ClipboardList} title="Screenings" count={screenings?.length || 0} defaultOpen={false}>
        {screenings?.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-100/50">
                  <th className="text-left py-2 px-3 font-medium text-xs">Screening</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Date</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Status</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Score</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Interpretation</th>
                  <th className="text-left py-2 px-3 font-medium text-xs">Performer</th>
                </tr>
              </thead>
              <tbody>
                {screenings.map((s: any) => (
                  <tr key={s.id} className="border-b hover:bg-white">
                    <td className="py-2 px-3 font-medium">{s.name}</td>
                    <td className="py-2 px-3 text-slate-500">{s.date || "—"}</td>
                    <td className="py-2 px-3">
                      <Badge variant="outline" className={`text-[10px] ${s.status === "completed" ? "bg-green-50 text-green-700 border-green-200" : "bg-slate-50 text-slate-500"}`}>
                        {s.status || "—"}
                      </Badge>
                    </td>
                    <td className="py-2 px-3 text-slate-500">{s.score || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{s.interpretation || "—"}</td>
                    <td className="py-2 px-3 text-slate-500">{s.performer || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState message="No screenings recorded" />}
      </CollapsibleCard>

      <Card className="bg-slate-50/50">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2 cursor-pointer select-none" onClick={() => setVitalsOpen(!vitalsOpen)}>
              <Thermometer className="w-4 h-4 text-blue-600" /> Vitals & Charts
              <span className="text-xs text-slate-400 font-normal">({vitals?.length || 0})</span>
              <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${vitalsOpen ? "rotate-0" : "-rotate-90"}`} />
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAddVital(!showAddVital)}
              className="text-xs border-blue-300 text-blue-700 hover:bg-blue-50 h-7 px-2.5"
            >
              {showAddVital ? <X className="w-3 h-3 mr-1" /> : <Plus className="w-3 h-3 mr-1" />}
              {showAddVital ? "Cancel" : "Add Vital"}
            </Button>
          </div>
        </CardHeader>
        {vitalsOpen && <CardContent>
          {showAddVital && (
            <div className="mb-4 p-4 bg-white rounded-lg border border-blue-200 space-y-3">
              <h4 className="text-sm font-semibold text-slate-700">New Manual Vital Entry</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <Label className="text-xs text-slate-600">Vital Type</Label>
                  <Select value={vitalType} onValueChange={handleVitalTypeChange}>
                    <SelectTrigger className="h-8 text-xs mt-1">
                      <SelectValue placeholder="Select type..." />
                    </SelectTrigger>
                    <SelectContent>
                      {vitalTypeOptions.map((opt) => (
                        <SelectItem key={opt.label} value={opt.label}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {vitalType === "Blood Pressure" ? (
                  <>
                    <div>
                      <Label className="text-xs text-slate-600">Systolic</Label>
                      <Input type="number" value={systolic} onChange={(e) => setSystolic(e.target.value)} placeholder="120" className="h-8 text-xs mt-1" />
                    </div>
                    <div>
                      <Label className="text-xs text-slate-600">Diastolic</Label>
                      <Input type="number" value={diastolic} onChange={(e) => setDiastolic(e.target.value)} placeholder="80" className="h-8 text-xs mt-1" />
                    </div>
                  </>
                ) : (
                  <div>
                    <Label className="text-xs text-slate-600">Value</Label>
                    <Input type="text" value={vitalValue} onChange={(e) => setVitalValue(e.target.value)} placeholder="Enter value" className="h-8 text-xs mt-1" />
                  </div>
                )}
                <div>
                  <Label className="text-xs text-slate-600">Unit</Label>
                  <Input type="text" value={vitalUnit} onChange={(e) => setVitalUnit(e.target.value)} placeholder="Unit" className="h-8 text-xs mt-1" />
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Date/Time</Label>
                  <Input type="datetime-local" value={vitalDate} onChange={(e) => setVitalDate(e.target.value)} className="h-8 text-xs mt-1" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-slate-600">Notes (optional)</Label>
                <Textarea value={vitalNotes} onChange={(e) => setVitalNotes(e.target.value)} placeholder="Additional notes..." className="text-xs mt-1 min-h-[60px]" />
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Button
                  size="sm"
                  onClick={handleSaveVital}
                  disabled={!vitalType || (vitalType === "Blood Pressure" ? (!systolic || !diastolic) : !vitalValue) || addVitalMutation.isPending}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7 px-3"
                >
                  {addVitalMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Save className="w-3 h-3 mr-1" />}
                  {addVitalMutation.isPending ? "Saving..." : "Save Vital"}
                </Button>
                <Button variant="outline" size="sm" onClick={resetForm} className="text-xs h-7 px-3">
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {vitals?.length > 0 ? (
            <div className="space-y-6">
              {chartableVitals.map((vType) => {
                const readings = vitalsByType[vType];
                const last5 = readings.slice(-5);
                const isBP = vType === "Blood Pressure";
                const chartData = last5.map((v: any) => {
                  const date = v.recordedAt ? new Date(v.recordedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
                  if (isBP) {
                    const parts = String(v.value).split("/");
                    return { date, systolic: parseFloat(parts[0]) || 0, diastolic: parseFloat(parts[1]) || 0 };
                  }
                  return { date, value: parseFloat(v.value) || 0 };
                });

                return (
                  <div key={vType}>
                    <h4 className="text-sm font-semibold text-slate-700 mb-2">{vType}</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b bg-slate-100/50">
                              <th className="text-left py-1.5 px-2 font-medium text-xs">Date</th>
                              <th className="text-left py-1.5 px-2 font-medium text-xs">Value</th>
                              <th className="text-left py-1.5 px-2 font-medium text-xs">Unit</th>
                              <th className="text-left py-1.5 px-2 font-medium text-xs">Source</th>
                              <th className="text-left py-1.5 px-2 font-medium text-xs"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {last5.map((v: any) => (
                              <tr key={v.id} className="border-b">
                                <td className="py-1.5 px-2 text-xs">{v.recordedAt ? new Date(v.recordedAt).toLocaleDateString() : "—"}</td>
                                <td className="py-1.5 px-2 text-xs font-semibold">{v.value}</td>
                                <td className="py-1.5 px-2 text-xs text-slate-500">{v.unit || "—"}</td>
                                <td className="py-1.5 px-2">{sourceBadge(v)}</td>
                                <td className="py-1.5 px-2">
                                  {v.source === "manual" && (
                                    <button
                                      onClick={() => deleteVitalMutation.mutate(v.id)}
                                      disabled={deleteVitalMutation.isPending}
                                      className="text-red-400 hover:text-red-600 transition-colors p-0.5"
                                      title="Delete manual vital"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="h-40">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={chartData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                            <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" />
                            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                            {isBP ? (
                              <>
                                <Line type="monotone" dataKey="systolic" stroke="#2563eb" strokeWidth={2} dot={{ fill: "#2563eb", r: 4 }} name="Systolic" />
                                <Line type="monotone" dataKey="diastolic" stroke="#0891b2" strokeWidth={2} dot={{ fill: "#0891b2", r: 4 }} name="Diastolic" />
                              </>
                            ) : (
                              <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} dot={{ fill: "#0d9488", r: 4 }} activeDot={{ r: 6, fill: "#2563eb" }} />
                            )}
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>
                );
              })}

              {Object.keys(vitalsByType).filter((t) => !chartTypes.includes(t)).length > 0 && (
                <div>
                  <h4 className="text-sm font-semibold text-slate-700 mb-2">Other Vitals</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-slate-100/50">
                          <th className="text-left py-2 px-3 font-medium">Type</th>
                          <th className="text-left py-2 px-3 font-medium">Value</th>
                          <th className="text-left py-2 px-3 font-medium">Unit</th>
                          <th className="text-left py-2 px-3 font-medium">Date</th>
                          <th className="text-left py-2 px-3 font-medium">Source</th>
                          <th className="text-left py-2 px-3 font-medium"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.keys(vitalsByType)
                          .filter((t) => !chartTypes.includes(t))
                          .flatMap((t) => vitalsByType[t])
                          .map((v: any) => (
                            <tr key={v.id} className="border-b">
                              <td className="py-2 px-3 font-medium">{v.vitalType}</td>
                              <td className="py-2 px-3">{v.value}</td>
                              <td className="py-2 px-3 text-slate-500">{v.unit || "—"}</td>
                              <td className="py-2 px-3 text-slate-500">{v.recordedAt ? new Date(v.recordedAt).toLocaleDateString() : "—"}</td>
                              <td className="py-2 px-3">{sourceBadge(v)}</td>
                              <td className="py-2 px-3">
                                {v.source === "manual" && (
                                  <button
                                    onClick={() => deleteVitalMutation.mutate(v.id)}
                                    disabled={deleteVitalMutation.isPending}
                                    className="text-red-400 hover:text-red-600 transition-colors p-0.5"
                                    title="Delete manual vital"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : <EmptyState message="No vitals recorded" />}
        </CardContent>}
      </Card>

      {clinicalImpressions?.length > 0 && (
        <Card className="bg-slate-50/50">
          <CardHeader className="pb-2 cursor-pointer select-none" onClick={() => setClinicalImpressionsOpen(!clinicalImpressionsOpen)}>
            <CardTitle className="text-sm flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600" /> Clinical Impressions
              <span className="text-xs text-slate-400 font-normal">({clinicalImpressions.length})</span>
              <ChevronDown className={`w-4 h-4 text-slate-400 ml-auto transition-transform ${clinicalImpressionsOpen ? "rotate-0" : "-rotate-90"}`} />
            </CardTitle>
          </CardHeader>
          {clinicalImpressionsOpen && <CardContent>
            <div className="space-y-2">
              {clinicalImpressions.map((ci: any) => (
                <div key={ci.id} className="bg-white rounded-lg border px-3 py-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium">{ci.description || ci.code || "Clinical Note"}</span>
                    <div className="flex items-center gap-2">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${ci.status === "completed" ? "bg-green-50 text-green-700 border border-green-200" : "bg-blue-50 text-blue-700 border border-blue-200"}`}>
                        {ci.status || "—"}
                      </span>
                      {ci.date && <span className="text-xs text-slate-400">{new Date(ci.date).toLocaleDateString()}</span>}
                    </div>
                  </div>
                  {ci.summary && <p className="text-xs text-slate-600 mt-1">{ci.summary}</p>}
                  {ci.assessorName && <p className="text-[10px] text-slate-400 mt-1">Assessor: {ci.assessorName}</p>}
                </div>
              ))}
            </div>
          </CardContent>}
        </Card>
      )}
    </TabsContent>
  );
}

function EncountersTab({ encounters, appointments }: any) {
  const [encPage, setEncPage] = useState(1);
  const [apptPage, setApptPage] = useState(1);
  const perPage = 10;

  useEffect(() => { setEncPage(1); }, [encounters]);
  useEffect(() => { setApptPage(1); }, [appointments]);

  const sortedEncounters = useMemo(() => {
    if (!encounters?.length) return [];
    return [...encounters].sort((a: any, b: any) => {
      const da = new Date(a.startDate || 0).getTime();
      const db = new Date(b.startDate || 0).getTime();
      return db - da;
    });
  }, [encounters]);

  const sortedAppointments = useMemo(() => {
    if (!appointments?.length) return [];
    return [...appointments].sort((a: any, b: any) => {
      const da = new Date(a.startDate || 0).getTime();
      const db = new Date(b.startDate || 0).getTime();
      return db - da;
    });
  }, [appointments]);

  const encTotal = sortedEncounters.length;
  const encTotalPages = Math.ceil(encTotal / perPage);
  const encSlice = sortedEncounters.slice((encPage - 1) * perPage, encPage * perPage);

  const apptTotal = sortedAppointments.length;
  const apptTotalPages = Math.ceil(apptTotal / perPage);
  const apptSlice = sortedAppointments.slice((apptPage - 1) * perPage, apptPage * perPage);

  const renderPagination = (page: number, totalPages: number, total: number, setPage: (p: number) => void) => {
    if (totalPages <= 1) return null;
    const pages: (number | string)[] = [];
    for (let i = 1; i <= totalPages; i++) {
      if (i <= 3 || i >= totalPages - 1 || Math.abs(i - page) <= 1) {
        pages.push(i);
      } else if (pages[pages.length - 1] !== "...") {
        pages.push("...");
      }
    }
    return (
      <div className="flex items-center justify-between pt-3 border-t mt-2">
        <span className="text-xs text-slate-500">
          Showing {(page - 1) * perPage + 1} to {Math.min(page * perPage, total)} of {total} entries
        </span>
        <div className="flex items-center gap-1">
          <button onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1} className="px-2.5 py-1 text-xs border rounded hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">Previous</button>
          {pages.map((p, i) => typeof p === "string" ? (
            <span key={i} className="px-1 text-xs text-slate-400">...</span>
          ) : (
            <button key={i} onClick={() => setPage(p)} className={`px-2.5 py-1 text-xs rounded border ${p === page ? "bg-blue-500 text-white border-blue-500" : "hover:bg-slate-50 border-slate-200"}`}>{p}</button>
          ))}
          <button onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages} className="px-2.5 py-1 text-xs border rounded hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed">Next</button>
        </div>
      </div>
    );
  };

  return (
    <TabsContent value="encounters" className="mt-4 space-y-4">
      <Card className="border shadow-sm">
        <CardHeader className="pb-3 border-b bg-slate-50/80">
          <CardTitle className="text-sm font-semibold">Encounters</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {encTotal > 0 ? (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-slate-50">
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Classification</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Encounter</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Procedure Name</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Procedure Code</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">ICD10</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Date of Service</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Status</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Provider</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Source</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Claim Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {encSlice.map((enc: any) => (
                      <tr key={enc.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 text-xs capitalize">{enc.encounterType?.replace(/-/g, " ") || "—"}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-600">{enc.reasonCode || ""}</td>
                        <td className="py-2.5 px-3 text-xs">{enc.description || enc.reasonDisplay || ""}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{enc.reasonCode || ""}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{enc.reasonDisplay || ""}</td>
                        <td className="py-2.5 px-3 text-xs">{enc.startDate ? new Date(enc.startDate).toLocaleDateString() : "N/A"}</td>
                        <td className="py-2.5 px-3 text-xs capitalize">{enc.status || "Unknown"}</td>
                        <td className="py-2.5 px-3 text-xs">{enc.provider || ""}</td>
                        <td className="py-2.5 px-3 text-xs">Clinical Network</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500"></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 pb-3">
                {renderPagination(encPage, encTotalPages, encTotal, setEncPage)}
              </div>
            </div>
          ) : <div className="p-6"><EmptyState message="No encounters recorded — run a TC sync to pull visit history" /></div>}
        </CardContent>
      </Card>

      <Card className="border shadow-sm">
        <CardHeader className="pb-3 border-b bg-slate-50/80">
          <CardTitle className="text-sm flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" /> Appointments
            <span className="text-xs text-blue-500 font-normal">({apptTotal})</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {apptTotal > 0 ? (
            <div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-slate-50">
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Type</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Description</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Date</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Duration</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Participant</th>
                      <th className="text-left py-2.5 px-3 font-semibold text-xs text-slate-600">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apptSlice.map((appt: any) => (
                      <tr key={appt.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 text-xs capitalize">{appt.appointmentType?.replace(/-/g, " ") || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{appt.description || "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{appt.startDate ? new Date(appt.startDate).toLocaleDateString() : "—"}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{appt.minutesDuration ? `${appt.minutesDuration} min` : "—"}</td>
                        <td className="py-2.5 px-3 text-xs">{appt.participantName || "—"}</td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            appt.status === "fulfilled" || appt.status === "completed"
                              ? "bg-green-50 text-green-700 border border-green-200"
                              : appt.status === "cancelled" || appt.status === "noshow"
                                ? "bg-red-50 text-red-700 border border-red-200"
                                : appt.status === "pending"
                                  ? "bg-blue-50 text-blue-600 border border-blue-200"
                                  : "bg-slate-50 text-slate-500 border border-slate-200"
                          }`}>
                            {appt.status || "—"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 pb-3">
                {renderPagination(apptPage, apptTotalPages, apptTotal, setApptPage)}
              </div>
            </div>
          ) : <div className="p-6"><EmptyState message="No appointments" /></div>}
        </CardContent>
      </Card>
    </TabsContent>
  );
}

const CPT_LABELS: Record<string, string> = {
  "99490": "CCM",
  "99439": "CCM Additional",
  "99487": "CCM Complex",
  "99489": "CCM Complex Additional",
  "99457": "RPM Monthly Monitoring",
  "99458": "RPM Additional",
  "99484": "BHI",
  "99491": "CCM (Physician)",
  "99453": "RPM Setup",
  "99454": "RPM Device Supply",
  "99426": "PCM",
  "99427": "PCM Additional",
};

function TCClaimsTable({ claims, patient }: { claims: any[]; patient: any }) {
  const sortedClaims = [...claims].sort((a, b) => {
    const dateA = a.createdDate || a.billablePeriodStart || "";
    const dateB = b.createdDate || b.billablePeriodStart || "";
    return dateB.localeCompare(dateA);
  });

  const ehrId = patient?.mrn || "—";
  const practice = patient?.location || "—";
  const insuranceName = patient?.insuranceName || "—";
  const careManagerName = patient?.careManagerName || "—";

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b-2 border-blue-200 bg-blue-50/60">
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">EHR ID</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">Insurance</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">Practice</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">Date of Service</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs min-w-[220px]">CPT Code</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs min-w-[140px]">Note</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">Provider</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">Care Manager</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs">POS</th>
            <th className="text-left py-2.5 px-2 font-semibold text-blue-900 text-xs min-w-[110px]">TC Claim</th>
          </tr>
        </thead>
        <tbody>
          {sortedClaims.map((claim: any) => {
            const procedures = typeof claim.procedures === "string" ? JSON.parse(claim.procedures) : claim.procedures;
            const diagnoses = typeof claim.diagnoses === "string" ? JSON.parse(claim.diagnoses) : claim.diagnoses;

            const uniqueDiagnoses = diagnoses?.reduce((acc: any[], d: any) => {
              if (d.code && !acc.find((a: any) => a.code === d.code)) acc.push(d);
              return acc;
            }, []) || [];

            const cptParts = procedures?.map((p: any) => {
              const label = CPT_LABELS[p.code] || p.display || p.code;
              const mult = p.multiplier && p.multiplier > 1 ? `${p.multiplier} \u00d7 ` : "";
              return { code: p.code, label, mult };
            }) || [];

            const infoText = claim.submittedInfo || "";
            const minutesMatch = infoText.match(/(\d+)\s*minutes/i);
            const minutes = minutesMatch ? parseInt(minutesMatch[1]) : null;
            const programMatch = infoText.match(/^(CCM|RPM|BHI|PCM)\s/i);
            const monthMatch = infoText.match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i);

            const noteTitle = monthMatch
              ? `${programMatch?.[1]?.toUpperCase() || ""} ${monthMatch[1]} ${monthMatch[2]}`
              : infoText;

            const dateOfService = claim.createdDate
              ? new Date(claim.createdDate).toLocaleDateString()
              : "—";

            const billableDate = claim.billablePeriodStart
              ? new Date(claim.billablePeriodStart).toLocaleDateString()
              : claim.createdDate
                ? new Date(claim.createdDate).toLocaleDateString()
                : "—";

            return (
              <tr key={claim.id} className="border-b border-slate-100 hover:bg-blue-50/30 align-top">
                <td className="py-3 px-2 text-xs text-slate-700">{ehrId}</td>
                <td className="py-3 px-2 text-xs text-slate-600">{insuranceName}</td>
                <td className="py-3 px-2 text-xs text-slate-600">{practice}</td>
                <td className="py-3 px-2 text-xs text-slate-600">{dateOfService}</td>
                <td className="py-3 px-2">
                  <div className="space-y-0.5">
                    {cptParts.map((p: any, i: number) => (
                      <div key={i}>
                        <span className="font-semibold text-slate-800 text-xs">
                          {p.mult}{p.code} - {p.label};
                        </span>
                      </div>
                    ))}
                    {uniqueDiagnoses.length > 0 && (
                      <div className="mt-1 space-y-0.5">
                        {uniqueDiagnoses.map((d: any, i: number) => (
                          <div key={i} className="text-[11px] leading-tight">
                            <span className="text-green-600 font-medium">{d.text || ""}</span>
                            <br />
                            <span className="text-green-500">{d.code} {d.text?.replace(/\s*\(.*\)$/, "") || ""}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </td>
                <td className="py-3 px-2">
                  <div className="text-xs text-slate-700">{noteTitle}</div>
                  {minutes !== null && (
                    <div className="mt-0.5">
                      <span className={`font-bold text-xs ${minutes >= 20 ? "text-green-600" : "text-blue-600"}`}>
                        {minutes} minutes
                      </span>
                      <div className="text-[10px] text-slate-400">Goal: 20 Minutes</div>
                    </div>
                  )}
                </td>
                <td className="py-3 px-2 text-xs text-blue-600">
                  {claim.providerName || claim.providerRef?.replace("Practitioner/", "Pract. #") || "—"}
                </td>
                <td className="py-3 px-2 text-xs text-slate-600">
                  {claim.careManagerName || careManagerName}
                </td>
                <td className="py-3 px-2 text-xs text-slate-600">Office</td>
                <td className="py-3 px-2 text-xs text-slate-500">
                  <div>TC ID: {claim.tcClaimId || "—"}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Billable Date:<br />{billableDate}</div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BillingTab({ enrollments, tcClaims, patient }: any) {
  const activeEnrollments = enrollments?.filter((e: any) => e.status === "enrolled") || [];

  return (
    <TabsContent value="billing" className="mt-4 space-y-4">
      <Card className="bg-slate-50/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-blue-600" /> Active Program Enrollments
          </CardTitle>
        </CardHeader>
        <CardContent>
          {activeEnrollments.length > 0 ? (
            <div className="space-y-1.5">
              {activeEnrollments.map((e: any) => (
                <div key={e.id} className="bg-white rounded-lg border px-3 py-2 text-sm flex items-center justify-between">
                  <span className="font-medium">{e.programType}</span>
                  <span className="text-xs text-slate-400">
                    Enrolled: {e.enrolledAt ? new Date(e.enrolledAt).toLocaleDateString() : "—"}
                  </span>
                </div>
              ))}
            </div>
          ) : <EmptyState message="No active enrollments" />}
        </CardContent>
      </Card>

      {tcClaims?.length > 0 && (
        <Card className="bg-slate-50/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" /> TC Claims
              <span className="text-xs text-slate-400 font-normal">({tcClaims.length})</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TCClaimsTable claims={tcClaims} patient={patient} />
          </CardContent>
        </Card>
      )}

      <div className="bg-blue-50 rounded-lg border border-blue-200 p-3">
        <p className="text-xs text-blue-700">Detailed billing management is available in the Billing module.</p>
      </div>
    </TabsContent>
  );
}

function TimeLogsTab({ timeLogs }: any) {
  const grouped = useMemo(() => {
    if (!timeLogs?.length) return {};
    const groups: Record<string, any[]> = {};
    timeLogs.forEach((log: any) => {
      const key = log.month && log.year ? `${log.month} ${log.year}` : "Unknown";
      if (!groups[key]) groups[key] = [];
      groups[key].push(log);
    });
    return groups;
  }, [timeLogs]);

  const totalMinutes = timeLogs?.reduce((sum: number, l: any) => sum + (l.minutes || 0), 0) || 0;

  const formatMinutes = (mins: number) => {
    const m = Math.floor(mins);
    const s = Math.round((mins - m) * 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <TabsContent value="time-logs" className="mt-4 space-y-4">
      <Card className="bg-slate-50/50">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" /> Time Logs
              <span className="text-xs text-slate-400 font-normal">({timeLogs?.length || 0} entries)</span>
            </CardTitle>
            <div className="text-sm font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded px-3 py-1">
              Total: {formatMinutes(totalMinutes)}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {timeLogs?.length > 0 ? (
            <div className="space-y-4">
              {Object.entries(grouped).map(([monthKey, logs]) => {
                const monthTotal = (logs as any[]).reduce((sum: number, l: any) => sum + (l.minutes || 0), 0);
                return (
                  <div key={monthKey}>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-semibold text-slate-600 uppercase">{monthKey}</h4>
                      <span className="text-xs font-semibold text-blue-700">{formatMinutes(monthTotal)} care time</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-slate-100/50">
                            <th className="text-left py-2 px-3 font-medium">Category</th>
                            <th className="text-left py-2 px-3 font-medium">Description</th>
                            <th className="text-left py-2 px-3 font-medium">Logged By</th>
                            <th className="text-left py-2 px-3 font-medium">Performed By</th>
                            <th className="text-left py-2 px-3 font-medium">Date</th>
                            <th className="text-right py-2 px-3 font-medium">Time</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(logs as any[]).map((log: any) => (
                            <tr key={log.id} className="border-b hover:bg-white">
                              <td className="py-2 px-3">
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                                  {log.programType || "—"}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-600">{log.description || "—"}</td>
                              <td className="py-2 px-3">{log.loggedByName || log.staffName || "—"}</td>
                              <td className="py-2 px-3">{log.staffName || "—"}</td>
                              <td className="py-2 px-3 text-slate-500">{log.logDate ? new Date(log.logDate).toLocaleDateString() : "—"}</td>
                              <td className="py-2 px-3 font-semibold text-right">{formatMinutes(log.minutes || 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <EmptyState message="No time logs recorded — run a TC sync to pull time log data" />}
        </CardContent>
      </Card>
    </TabsContent>
  );
}

function DocumentsTab({ documents }: any) {
  return (
    <TabsContent value="documents" className="mt-4 space-y-4">
      <Card className="bg-slate-50/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-600" /> Documents
            <span className="text-xs text-slate-400 font-normal">({documents?.length || 0})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {documents?.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-100/50">
                    <th className="text-left py-2 px-3 font-medium">Description</th>
                    <th className="text-left py-2 px-3 font-medium">Type</th>
                    <th className="text-left py-2 px-3 font-medium">Date</th>
                    <th className="text-left py-2 px-3 font-medium">Author</th>
                    <th className="text-left py-2 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc: any) => (
                    <tr key={doc.id} className="border-b hover:bg-white">
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-medium">{doc.description || doc.contentType || "Document"}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-500">{doc.category || doc.contentType || "—"}</td>
                      <td className="py-2 px-3 text-xs">{doc.date ? new Date(doc.date).toLocaleDateString() : "—"}</td>
                      <td className="py-2 px-3">{doc.authorName || "—"}</td>
                      <td className="py-2 px-3">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${doc.status === "current" ? "bg-green-50 text-green-700 border border-green-200" : "bg-slate-50 text-slate-500 border border-slate-200"}`}>
                          {doc.status || "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bg-blue-50 rounded-lg border border-blue-200 p-4 text-center">
              <FolderOpen className="w-8 h-8 text-blue-400 mx-auto mb-2" />
              <p className="text-sm text-blue-700 font-medium">No Documents Found</p>
              <p className="text-xs text-blue-600 mt-1">Run a TC sync to pull patient documents from ThoroughCare.</p>
            </div>
          )}
        </CardContent>
      </Card>
    </TabsContent>
  );
}

function DevicesTab({ patient, patientId }: any) {
  const [rpmSection, setRpmSection] = useState<"devices" | "order" | "orders">("devices");
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [replacingDevice, setReplacingDevice] = useState<any>(null);
  const [orderForm, setOrderForm] = useState({
    deviceTypeName: "",
    hardwareUuid: "",
    shippingName: "",
    shippingAddress: "",
    shippingCity: "",
    shippingState: "",
    shippingZip: "",
    shippingPhone: "",
    shippingEmail: "",
    requireSignature: false,
    shipGatewayOnly: false,
  });
  const [replaceForm, setReplaceForm] = useState({
    reason: "",
    shippingName: "",
    shippingAddress: "",
    shippingCity: "",
    shippingState: "",
    shippingZip: "",
    shippingPhone: "",
  });
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: devices, isLoading: devicesLoading } = useQuery({
    queryKey: ["/api/admin/tenovi/patients", patientId, "devices"],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/tenovi/patients/${patientId}/devices`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!patientId,
    staleTime: 60000,
  });

  const { data: measurements, isLoading: measurementsLoading } = useQuery({
    queryKey: ["/api/admin/tenovi/patients", patientId, "measurements"],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/tenovi/patients/${patientId}/measurements?limit=100`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!patientId && (devices?.length > 0),
    staleTime: 60000,
  });

  const { data: deviceTypes } = useQuery({
    queryKey: ["/api/admin/tenovi/device-types"],
    queryFn: async () => {
      const res = await adminFetch("/api/admin/tenovi/device-types");
      if (!res.ok) return [];
      return res.json();
    },
    staleTime: 3600000,
  });

  const { data: bulkOrders, isLoading: ordersLoading } = useQuery({
    queryKey: ["/api/admin/tenovi/bulk-orders"],
    queryFn: async () => {
      const res = await adminFetch("/api/admin/tenovi/bulk-orders?pageSize=20");
      if (!res.ok) return { count: 0, results: [] };
      return res.json();
    },
    enabled: rpmSection === "orders",
    staleTime: 60000,
  });

  const orderMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await adminFetch(`/api/admin/tenovi/patients/${patientId}/order-device`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to order device");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/tenovi/patients", patientId, "devices"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/tenovi/bulk-orders"] });
      toast({ title: "Device Ordered", description: "The device order has been submitted to Tenovi" });
      setShowOrderForm(false);
      setOrderForm({ deviceTypeName: "", hardwareUuid: "", shippingName: "", shippingAddress: "", shippingCity: "", shippingState: "", shippingZip: "", shippingPhone: "", shippingEmail: "", requireSignature: false, shipGatewayOnly: false });
    },
    onError: (error: any) => {
      toast({ title: "Order Failed", description: error.message, variant: "destructive" });
    },
  });

  const replaceMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await adminFetch(`/api/admin/tenovi/patients/${patientId}/replacement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to order replacement");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/tenovi/patients", patientId, "devices"] });
      toast({ title: "Replacement Ordered", description: "The replacement order has been submitted" });
      setReplacingDevice(null);
      setReplaceForm({ reason: "", shippingName: "", shippingAddress: "", shippingCity: "", shippingState: "", shippingZip: "", shippingPhone: "" });
    },
    onError: (error: any) => {
      toast({ title: "Replacement Failed", description: error.message, variant: "destructive" });
    },
  });

  const handleOrderSubmit = () => {
    if (!orderForm.deviceTypeName) {
      toast({ title: "Select a device type", variant: "destructive" });
      return;
    }
    if (!orderForm.shippingName || !orderForm.shippingAddress || !orderForm.shippingCity || !orderForm.shippingState || !orderForm.shippingZip) {
      toast({ title: "Complete shipping address required", description: "Fill in all shipping fields to have the device delivered", variant: "destructive" });
      return;
    }
    const payload: any = {
      deviceTypeName: orderForm.deviceTypeName,
      hardwareUuid: orderForm.hardwareUuid || null,
      fulfillmentRequest: {
        shipping_name: orderForm.shippingName,
        shipping_address: orderForm.shippingAddress,
        shipping_city: orderForm.shippingCity,
        shipping_state: orderForm.shippingState,
        shipping_zip_code: orderForm.shippingZip,
        shipping_phone_number: orderForm.shippingPhone || undefined,
        shipping_email: orderForm.shippingEmail || undefined,
        require_signature: orderForm.requireSignature,
        ship_gateway_only: orderForm.shipGatewayOnly,
      },
    };
    orderMutation.mutate(payload);
  };

  const handleReplaceSubmit = () => {
    if (!replaceForm.shippingName || !replaceForm.shippingAddress || !replaceForm.shippingCity || !replaceForm.shippingState || !replaceForm.shippingZip) {
      toast({ title: "Complete shipping address required", variant: "destructive" });
      return;
    }
    replaceMutation.mutate({
      hwiDeviceId: replacingDevice.hwi_device_id || replacingDevice.id,
      reason: replaceForm.reason || undefined,
      shipping_name: replaceForm.shippingName,
      shipping_address: replaceForm.shippingAddress,
      shipping_city: replaceForm.shippingCity,
      shipping_state: replaceForm.shippingState,
      shipping_zip_code: replaceForm.shippingZip,
      shipping_phone_number: replaceForm.shippingPhone || undefined,
    });
  };

  const prefillShipping = () => {
    const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(" ");
    setOrderForm(prev => ({
      ...prev,
      shippingName: name || prev.shippingName,
      shippingAddress: patient?.address || prev.shippingAddress,
      shippingCity: patient?.city || prev.shippingCity,
      shippingState: patient?.state || prev.shippingState,
      shippingZip: patient?.zipCode || prev.shippingZip,
      shippingPhone: patient?.phone || prev.shippingPhone,
      shippingEmail: patient?.email || prev.shippingEmail,
    }));
  };

  const prefillReplaceShipping = () => {
    const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(" ");
    setReplaceForm(prev => ({
      ...prev,
      shippingName: name || prev.shippingName,
      shippingAddress: patient?.address || prev.shippingAddress,
      shippingCity: patient?.city || prev.shippingCity,
      shippingState: patient?.state || prev.shippingState,
      shippingZip: patient?.zipCode || prev.shippingZip,
      shippingPhone: patient?.phone || prev.shippingPhone,
    }));
  };

  const [showThresholdConfig, setShowThresholdConfig] = useState(false);
  const [selectedChartMetric, setSelectedChartMetric] = useState<string | null>(null);
  const [thresholdForm, setThresholdForm] = useState<Record<string, { highValue1: string; lowValue1: string; highValue2: string; lowValue2: string; notifyCareManager: boolean }>>({});

  const { data: thresholdConfigs, refetch: refetchThresholds } = useQuery({
    queryKey: ["/api/admin/rpm-thresholds", patientId],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/rpm-thresholds/${patientId}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!patientId,
  });

  const { data: thresholdAlerts, refetch: refetchAlerts } = useQuery({
    queryKey: ["/api/admin/rpm-alerts", patientId],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/rpm-alerts/${patientId}`);
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!patientId,
  });

  const thresholdMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await adminFetch(`/api/admin/rpm-thresholds/${patientId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to save threshold");
      return res.json();
    },
    onSuccess: () => {
      refetchThresholds();
      toast({ title: "Threshold Saved", description: "Alert threshold has been updated" });
    },
  });

  const checkThresholdsMutation = useMutation({
    mutationFn: async (meas: any[]) => {
      const res = await adminFetch(`/api/admin/rpm-thresholds/${patientId}/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ measurements: meas }),
      });
      if (!res.ok) return { alerts: [] };
      return res.json();
    },
    onSuccess: (data) => {
      if (data.alerts?.length > 0) {
        refetchAlerts();
        toast({
          title: `${data.alerts.length} Threshold Alert${data.alerts.length > 1 ? "s" : ""}`,
          description: "New readings exceed configured thresholds",
          variant: "destructive",
        });
      }
    },
  });

  const dismissAlertMutation = useMutation({
    mutationFn: async (alertId: number) => {
      await adminFetch(`/api/admin/rpm-alerts/dismiss/${alertId}`, { method: "POST" });
    },
    onSuccess: () => refetchAlerts(),
  });

  const dismissAllAlertsMutation = useMutation({
    mutationFn: async () => {
      await adminFetch(`/api/admin/rpm-alerts/dismiss-all/${patientId}`, { method: "POST" });
    },
    onSuccess: () => {
      refetchAlerts();
      toast({ title: "All alerts dismissed" });
    },
  });

  const lastCheckedRef = useMemo(() => ({ current: "" }), []);
  useEffect(() => {
    if (measurements?.length && thresholdConfigs?.length && !checkThresholdsMutation.isPending) {
      const checkKey = `${measurements[0]?.timestamp}-${measurements.length}-${thresholdConfigs.length}`;
      if (lastCheckedRef.current === checkKey) return;
      lastCheckedRef.current = checkKey;
      const recent = measurements.slice(0, 20);
      checkThresholdsMutation.mutate(recent);
    }
  }, [measurements, thresholdConfigs]);

  const thresholdConfigMap = useMemo(() => {
    if (!thresholdConfigs?.length) return {};
    const map: Record<string, any> = {};
    thresholdConfigs.forEach((c: any) => { map[c.metric] = c; });
    return map;
  }, [thresholdConfigs]);

  const activeAlertsByMetric = useMemo(() => {
    if (!thresholdAlerts?.length) return {};
    const map: Record<string, any[]> = {};
    thresholdAlerts.forEach((a: any) => {
      if (!map[a.metric]) map[a.metric] = [];
      map[a.metric].push(a);
    });
    return map;
  }, [thresholdAlerts]);

  const getChartData = (readings: any[], metric: string) => {
    return readings.slice().reverse().map((r: any) => {
      const v1 = parseFloat(r.value_1);
      const v2 = r.value_2 ? parseFloat(r.value_2) : null;
      const date = r.timestamp ? new Date(r.timestamp) : null;
      return {
        date: date ? `${date.getMonth() + 1}/${date.getDate()}` : "",
        fullDate: date ? date.toLocaleDateString() : "",
        value1: v1,
        value2: v2,
        metric,
      };
    });
  };

  const handleSaveThreshold = (metric: string) => {
    const form = thresholdForm[metric];
    if (!form) return;
    thresholdMutation.mutate({
      metric,
      practiceId: patient?.practiceId,
      highValue1: form.highValue1 ? parseFloat(form.highValue1) : null,
      lowValue1: form.lowValue1 ? parseFloat(form.lowValue1) : null,
      highValue2: form.highValue2 ? parseFloat(form.highValue2) : null,
      lowValue2: form.lowValue2 ? parseFloat(form.lowValue2) : null,
      notifyCareManager: form.notifyCareManager,
    });
  };

  const hasDevices = devices && devices.length > 0;

  const statusConfig: Record<string, { color: string; bg: string; border: string }> = {
    "Connected": { color: "text-green-700", bg: "bg-green-50", border: "border-green-200" },
    "Unlinked": { color: "text-slate-500", bg: "bg-slate-50", border: "border-slate-200" },
    "Pending": { color: "text-amber-700", bg: "bg-amber-50", border: "border-amber-200" },
  };

  const shippingStatusLabels: Record<string, string> = {
    "DR": "Draft", "RQ": "Requested", "CA": "Action Required",
    "OH": "On Hold", "RS": "Ready to Ship", "SH": "Shipped", "DE": "Delivered",
  };

  const metricDisplayName: Record<string, string> = {
    "blood_pressure": "Blood Pressure", "pulse": "Pulse", "weight": "Weight",
    "blood_glucose": "Blood Glucose", "spo2": "SpO2", "temperature": "Temperature",
    "peak_flow": "Peak Flow",
  };

  const formatMeasurementValue = (m: any) => {
    const v1 = parseFloat(m.value_1);
    const v2 = parseFloat(m.value_2);
    if (m.metric === "blood_pressure") return `${Math.round(v1)}/${Math.round(v2)} mmHg`;
    if (m.metric === "pulse") return `${Math.round(v1)} bpm`;
    if (m.metric === "weight") return `${v1.toFixed(1)} lbs`;
    if (m.metric === "blood_glucose") return `${Math.round(v1)} mg/dL`;
    if (m.metric === "spo2") return `${Math.round(v1)}%`;
    if (m.metric === "temperature") return `${v1.toFixed(1)}°F`;
    return `${v1}${v2 ? ` / ${v2}` : ""}`;
  };

  const metricIcon: Record<string, { icon: any; color: string }> = {
    "blood_pressure": { icon: Heart, color: "text-rose-500" },
    "pulse": { icon: Activity, color: "text-red-500" },
    "weight": { icon: Gauge, color: "text-blue-500" },
    "blood_glucose": { icon: Droplets, color: "text-amber-500" },
    "spo2": { icon: Activity, color: "text-cyan-500" },
    "temperature": { icon: Thermometer, color: "text-orange-500" },
  };

  const groupedMeasurements = useMemo(() => {
    if (!measurements?.length) return {};
    const groups: Record<string, any[]> = {};
    measurements.forEach((m: any) => {
      if (m.metric === "battery_percentage" || m.metric === "irregular_heartbeat") return;
      if (!groups[m.metric]) groups[m.metric] = [];
      groups[m.metric].push(m);
    });
    return groups;
  }, [measurements]);

  useEffect(() => {
    if (!showThresholdConfig) return;
    const metrics = Object.keys(groupedMeasurements);
    if (!metrics.length) return;
    setThresholdForm(prev => {
      const next = { ...prev };
      let changed = false;
      metrics.forEach(metric => {
        if (!next[metric]) {
          const existing = thresholdConfigMap[metric];
          next[metric] = {
            highValue1: existing?.highValue1?.toString() || "",
            lowValue1: existing?.lowValue1?.toString() || "",
            highValue2: existing?.highValue2?.toString() || "",
            lowValue2: existing?.lowValue2?.toString() || "",
            notifyCareManager: existing?.notifyCareManager !== false,
          };
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [showThresholdConfig, groupedMeasurements, thresholdConfigMap]);

  const existingGateways = useMemo(() => {
    if (!devices?.length) return [];
    const gws = new Set<string>();
    devices.forEach((d: any) => {
      if (d.device?.hardware_uuid) gws.add(d.device.hardware_uuid);
    });
    return Array.from(gws);
  }, [devices]);

  return (
    <TabsContent value="devices" className="mt-4 space-y-4">
      <div className="flex items-center gap-2 mb-2">
        {[
          { key: "devices" as const, label: "Devices & Readings", icon: Monitor },
          { key: "order" as const, label: "Order Device", icon: Plus },
          { key: "orders" as const, label: "Order History", icon: Package },
        ].map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            variant={rpmSection === key ? "default" : "outline"}
            size="sm"
            className={rpmSection === key ? "bg-blue-600 hover:bg-blue-700 text-white" : ""}
            onClick={() => setRpmSection(key)}
          >
            <Icon className="w-3.5 h-3.5 mr-1.5" /> {label}
          </Button>
        ))}
      </div>

      {rpmSection === "devices" && (
        <>
          {(devicesLoading || measurementsLoading) && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-blue-500 mr-2" />
              <span className="text-sm text-slate-500">Loading device data...</span>
            </div>
          )}

          {!devicesLoading && hasDevices && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {devices.map((d: any) => {
                  const sc = statusConfig[d.status] || statusConfig["Pending"];
                  const fulfillment = d.device?.fulfillment_request;
                  const shippingLabel = fulfillment ? (shippingStatusLabels[fulfillment.shipping_status] || fulfillment.shipping_status) : null;
                  return (
                    <Card key={d.id} className="border shadow-sm">
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
                              <Monitor className="w-4 h-4 text-blue-600" />
                            </div>
                            <div>
                              <p className="font-semibold text-sm">{d.device?.name || "Unknown Device"}</p>
                              {d.device?.model_number && (
                                <p className="text-[10px] text-slate-400">{d.device.model_number}</p>
                              )}
                            </div>
                          </div>
                          <Badge variant="outline" className={`text-[10px] ${sc.bg} ${sc.color} ${sc.border}`}>
                            {d.status}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {d.device?.hardware_uuid && (
                            <div>
                              <p className="text-[10px] text-slate-400 uppercase">Gateway</p>
                              <p className="font-medium text-slate-600">{d.device.hardware_uuid}</p>
                            </div>
                          )}
                          {d.last_measurement && (
                            <div>
                              <p className="text-[10px] text-slate-400 uppercase">Last Reading</p>
                              <p className="font-medium text-slate-600">{new Date(d.last_measurement).toLocaleDateString()}</p>
                            </div>
                          )}
                          {d.connected_on && (
                            <div>
                              <p className="text-[10px] text-slate-400 uppercase">Connected</p>
                              <p className="font-medium text-slate-600">{new Date(d.connected_on).toLocaleDateString()}</p>
                            </div>
                          )}
                          {shippingLabel && (
                            <div>
                              <p className="text-[10px] text-slate-400 uppercase">Shipping</p>
                              <p className="font-medium text-slate-600">{shippingLabel}</p>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 mt-3 pt-2 border-t">
                          {fulfillment?.shipping_tracking_link && (
                            <a
                              href={fulfillment.shipping_tracking_link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline"
                            >
                              <Truck className="w-3 h-3" /> Track Shipment
                            </a>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-[11px] h-6 px-2 text-slate-500 hover:text-blue-700"
                            onClick={() => {
                              setReplacingDevice(d);
                              prefillReplaceShipping();
                            }}
                          >
                            <Replace className="w-3 h-3 mr-1" /> Replace
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {thresholdAlerts?.length > 0 && (
                <Card className="border-red-200 bg-red-50/50">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2 text-red-700">
                        <Bell className="w-4 h-4" /> Threshold Alerts
                        <Badge variant="destructive" className="text-[10px] h-5">{thresholdAlerts.length}</Badge>
                      </CardTitle>
                      <Button variant="ghost" size="sm" className="text-[11px] h-6 text-red-600 hover:text-red-800" onClick={() => dismissAllAlertsMutation.mutate()}>
                        <BellOff className="w-3 h-3 mr-1" /> Dismiss All
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-1.5">
                    {thresholdAlerts.slice(0, 5).map((alert: any) => {
                      const dirLabel = alert.thresholdDirection?.includes("above") ? "above" : "below";
                      const metricLabel = metricDisplayName[alert.metric] || alert.metric;
                      return (
                        <div key={alert.id} className="flex items-center justify-between bg-white rounded-lg border border-red-100 p-2.5">
                          <div className="flex items-center gap-2">
                            <AlertCircle className={`w-4 h-4 ${alert.severity === "critical" ? "text-red-500" : "text-amber-500"}`} />
                            <div>
                              <p className="text-xs font-medium text-slate-700">
                                {metricLabel}: <span className="font-bold">{alert.triggerValue}{alert.triggerValue2 ? `/${alert.triggerValue2}` : ""}</span> is {dirLabel} threshold ({alert.thresholdValue})
                              </p>
                              <p className="text-[10px] text-slate-400">
                                {alert.measurementTimestamp ? new Date(alert.measurementTimestamp).toLocaleString() : new Date(alert.createdAt).toLocaleString()}
                              </p>
                            </div>
                          </div>
                          <Button variant="ghost" size="sm" className="h-6 w-6 p-0 text-slate-400 hover:text-red-600" onClick={() => dismissAlertMutation.mutate(alert.id)}>
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              {!measurementsLoading && Object.keys(groupedMeasurements).length > 0 && (
                <Card className="bg-slate-50/50">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-sm flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-blue-600" /> Vitals & Trends
                        <span className="text-xs text-slate-400 font-normal">({measurements?.length || 0} total)</span>
                      </CardTitle>
                      <Button
                        variant={showThresholdConfig ? "default" : "outline"}
                        size="sm"
                        className={`text-[11px] h-7 ${showThresholdConfig ? "bg-amber-600 hover:bg-amber-700 text-white" : ""}`}
                        onClick={() => setShowThresholdConfig(!showThresholdConfig)}
                      >
                        <Settings className="w-3 h-3 mr-1" /> Thresholds
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {showThresholdConfig && (
                      <Card className="border-amber-200 bg-amber-50/30">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-xs text-amber-800 flex items-center gap-1.5">
                            <Settings className="w-3.5 h-3.5" /> Configure Alert Thresholds
                          </CardTitle>
                          <p className="text-[10px] text-amber-600">Set high/low limits for each vital sign. You'll be notified when readings go outside these ranges.</p>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {Object.keys(groupedMeasurements).map((metric) => {
                            const mi = metricIcon[metric] || { icon: Activity, color: "text-slate-500" };
                            const Icon = mi.icon;
                            const existing = thresholdConfigMap[metric];
                            const form = thresholdForm[metric] || { highValue1: "", lowValue1: "", highValue2: "", lowValue2: "", notifyCareManager: true };
                            const isBP = metric === "blood_pressure";
                            const unitLabel = metric === "blood_pressure" ? "mmHg" : metric === "pulse" ? "bpm" : metric === "weight" ? "lbs" : metric === "blood_glucose" ? "mg/dL" : metric === "spo2" ? "%" : metric === "temperature" ? "°F" : "";
                            return (
                              <div key={metric} className="bg-white rounded-lg border p-3">
                                <div className="flex items-center justify-between mb-2">
                                  <div className="flex items-center gap-1.5">
                                    <Icon className={`w-3.5 h-3.5 ${mi.color}`} />
                                    <span className="text-xs font-semibold">{metricDisplayName[metric] || metric}</span>
                                    {existing && <Badge variant="outline" className="text-[9px] h-4 bg-green-50 text-green-700 border-green-200">Active</Badge>}
                                  </div>
                                  <Button size="sm" className="h-6 text-[10px] bg-amber-600 hover:bg-amber-700 text-white" onClick={() => handleSaveThreshold(metric)} disabled={thresholdMutation.isPending}>
                                    <Save className="w-3 h-3 mr-1" /> Save
                                  </Button>
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <Label className="text-[10px] text-slate-500">High {isBP ? "Systolic" : ""} ({unitLabel})</Label>
                                    <Input className="h-7 text-xs mt-0.5" type="number" placeholder={isBP ? "140" : ""} value={form.highValue1} onChange={e => setThresholdForm(prev => ({ ...prev, [metric]: { ...form, highValue1: e.target.value } }))} />
                                  </div>
                                  <div>
                                    <Label className="text-[10px] text-slate-500">Low {isBP ? "Systolic" : ""} ({unitLabel})</Label>
                                    <Input className="h-7 text-xs mt-0.5" type="number" placeholder={isBP ? "90" : ""} value={form.lowValue1} onChange={e => setThresholdForm(prev => ({ ...prev, [metric]: { ...form, lowValue1: e.target.value } }))} />
                                  </div>
                                  {isBP && (
                                    <>
                                      <div>
                                        <Label className="text-[10px] text-slate-500">High Diastolic ({unitLabel})</Label>
                                        <Input className="h-7 text-xs mt-0.5" type="number" placeholder="90" value={form.highValue2} onChange={e => setThresholdForm(prev => ({ ...prev, [metric]: { ...form, highValue2: e.target.value } }))} />
                                      </div>
                                      <div>
                                        <Label className="text-[10px] text-slate-500">Low Diastolic ({unitLabel})</Label>
                                        <Input className="h-7 text-xs mt-0.5" type="number" placeholder="60" value={form.lowValue2} onChange={e => setThresholdForm(prev => ({ ...prev, [metric]: { ...form, lowValue2: e.target.value } }))} />
                                      </div>
                                    </>
                                  )}
                                </div>
                                <label className="flex items-center gap-1.5 mt-2 cursor-pointer">
                                  <input type="checkbox" className="w-3.5 h-3.5 rounded border-slate-300" checked={form.notifyCareManager} onChange={e => setThresholdForm(prev => ({ ...prev, [metric]: { ...form, notifyCareManager: e.target.checked } }))} />
                                  <span className="text-[10px] text-slate-600">Notify care manager when threshold is breached</span>
                                </label>
                              </div>
                            );
                          })}
                        </CardContent>
                      </Card>
                    )}

                    <div className="space-y-4">
                      {Object.entries(groupedMeasurements).map(([metric, readings]: [string, any[]]) => {
                        const latest = readings[0];
                        const mi = metricIcon[metric] || { icon: Activity, color: "text-slate-500" };
                        const Icon = mi.icon;
                        const chartData = getChartData(readings, metric);
                        const config = thresholdConfigMap[metric];
                        const alerts = activeAlertsByMetric[metric] || [];
                        const isExpanded = selectedChartMetric === metric;
                        const isBP = metric === "blood_pressure";

                        const latestV1 = parseFloat(latest.value_1);
                        const latestV2 = latest.value_2 ? parseFloat(latest.value_2) : null;
                        let statusColor = "text-green-600";
                        let statusBg = "bg-green-50 border-green-200";
                        if (config) {
                          if ((config.highValue1 && latestV1 > config.highValue1) || (config.lowValue1 && latestV1 < config.lowValue1)) {
                            statusColor = "text-red-600";
                            statusBg = "bg-red-50 border-red-200";
                          } else if (isBP && latestV2 !== null && ((config.highValue2 && latestV2 > config.highValue2) || (config.lowValue2 && latestV2 < config.lowValue2))) {
                            statusColor = "text-red-600";
                            statusBg = "bg-red-50 border-red-200";
                          }
                        }

                        return (
                          <div key={metric} className={`rounded-lg border bg-white overflow-hidden ${alerts.length > 0 ? "border-red-200" : ""}`}>
                            <div
                              className="flex items-center justify-between p-3 cursor-pointer hover:bg-slate-50/50 transition-colors"
                              onClick={() => setSelectedChartMetric(isExpanded ? null : metric)}
                            >
                              <div className="flex items-center gap-2.5">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${config ? statusBg : "bg-slate-100"}`}>
                                  <Icon className={`w-4 h-4 ${config ? statusColor : mi.color}`} />
                                </div>
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm font-semibold text-slate-800">{metricDisplayName[metric] || metric}</span>
                                    {alerts.length > 0 && <Badge variant="destructive" className="text-[9px] h-4 px-1">{alerts.length} alert{alerts.length !== 1 ? "s" : ""}</Badge>}
                                    {config && !alerts.length && <Badge variant="outline" className="text-[9px] h-4 px-1 bg-green-50 text-green-600 border-green-200">Normal</Badge>}
                                  </div>
                                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                    <span className="font-bold text-slate-700">{formatMeasurementValue(latest)}</span>
                                    <span>·</span>
                                    <span>{latest.timestamp ? new Date(latest.timestamp).toLocaleDateString() : "—"}</span>
                                    <span>·</span>
                                    <span>{readings.length} reading{readings.length !== 1 ? "s" : ""}</span>
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                {config && (
                                  <span className="text-[9px] text-slate-400 mr-1">
                                    {config.lowValue1 ? config.lowValue1 : "—"} – {config.highValue1 ? config.highValue1 : "—"}
                                  </span>
                                )}
                                {isExpanded ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="border-t bg-white p-3 space-y-3">
                                <div className="h-48">
                                  <ResponsiveContainer width="100%" height="100%">
                                    <LineChart data={chartData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                                      <XAxis dataKey="date" tick={{ fontSize: 10 }} stroke="#94a3b8" />
                                      <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" domain={['auto', 'auto']} />
                                      <Tooltip
                                        contentStyle={{ fontSize: 11, borderRadius: 8, border: "1px solid #e2e8f0" }}
                                        labelFormatter={(label) => `Date: ${label}`}
                                        formatter={(value: any, name: string) => {
                                          const labels: Record<string, string> = { value1: isBP ? "Systolic" : metricDisplayName[metric], value2: "Diastolic" };
                                          return [value, labels[name] || name];
                                        }}
                                      />
                                      <Line type="monotone" dataKey="value1" stroke={isBP ? "#ef4444" : "#f59e0b"} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name="value1" />
                                      {isBP && <Line type="monotone" dataKey="value2" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} name="value2" />}
                                      {config?.highValue1 && <ReferenceLine y={config.highValue1} stroke="#ef4444" strokeDasharray="5 5" label={{ value: `High ${config.highValue1}`, position: "right", fontSize: 9, fill: "#ef4444" }} />}
                                      {config?.lowValue1 && <ReferenceLine y={config.lowValue1} stroke="#f59e0b" strokeDasharray="5 5" label={{ value: `Low ${config.lowValue1}`, position: "right", fontSize: 9, fill: "#f59e0b" }} />}
                                      {isBP && config?.highValue2 && <ReferenceLine y={config.highValue2} stroke="#ef4444" strokeDasharray="3 3" strokeOpacity={0.5} />}
                                      {isBP && config?.lowValue2 && <ReferenceLine y={config.lowValue2} stroke="#f59e0b" strokeDasharray="3 3" strokeOpacity={0.5} />}
                                    </LineChart>
                                  </ResponsiveContainer>
                                </div>

                                {config && (
                                  <div className="flex items-center gap-3 text-[10px] text-slate-500 bg-slate-50 rounded-lg p-2">
                                    <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-red-500 inline-block" style={{ borderTop: "2px dashed #ef4444" }}></span> High: {config.highValue1 || "—"}</span>
                                    <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-amber-500 inline-block" style={{ borderTop: "2px dashed #f59e0b" }}></span> Low: {config.lowValue1 || "—"}</span>
                                    {isBP && <span>Diastolic: {config.lowValue2 || "—"} – {config.highValue2 || "—"}</span>}
                                  </div>
                                )}

                                <div className="space-y-0.5 max-h-40 overflow-y-auto">
                                  {readings.slice(0, 15).map((r: any, i: number) => {
                                    const v1 = parseFloat(r.value_1);
                                    const v2 = r.value_2 ? parseFloat(r.value_2) : null;
                                    let rowAlert = false;
                                    if (config) {
                                      if ((config.highValue1 && v1 > config.highValue1) || (config.lowValue1 && v1 < config.lowValue1)) rowAlert = true;
                                      if (isBP && v2 !== null && ((config.highValue2 && v2 > config.highValue2) || (config.lowValue2 && v2 < config.lowValue2))) rowAlert = true;
                                    }
                                    return (
                                      <div key={i} className={`flex items-center justify-between text-[11px] px-2 py-1 rounded ${rowAlert ? "bg-red-50 text-red-700 font-medium" : "text-slate-600"}`}>
                                        <div className="flex items-center gap-1.5">
                                          {rowAlert && <AlertCircle className="w-3 h-3 text-red-500" />}
                                          <span>{formatMeasurementValue(r)}</span>
                                        </div>
                                        <span className="text-[10px] text-slate-400">{r.timestamp ? new Date(r.timestamp).toLocaleString() : ""}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}

          {!devicesLoading && !hasDevices && (
            <Card className="bg-slate-50/50 border-dashed">
              <CardContent className="py-8 text-center">
                <Monitor className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-500">No devices assigned yet</p>
                <p className="text-xs text-slate-400 mt-1">Order a device to get started with remote patient monitoring</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setRpmSection("order")}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Order a Device
                </Button>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {rpmSection === "order" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" /> Order New Device
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label className="text-xs font-medium">Device Type</Label>
              <Select value={orderForm.deviceTypeName} onValueChange={(v) => setOrderForm(prev => ({ ...prev, deviceTypeName: v }))}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select a device type..." />
                </SelectTrigger>
                <SelectContent>
                  {deviceTypes?.filter((dt: any) => dt.in_stock).map((dt: any) => (
                    <SelectItem key={dt.id} value={dt.name}>
                      <div className="flex items-center justify-between w-full gap-3">
                        <span>{dt.name}</span>
                        {dt.up_front_cost > 0 && (
                          <span className="text-xs text-slate-400">${dt.up_front_cost.toFixed(2)}</span>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {orderForm.deviceTypeName && deviceTypes && (() => {
                const selected = deviceTypes.find((dt: any) => dt.name === orderForm.deviceTypeName);
                if (!selected) return null;
                return (
                  <div className="mt-2 p-2 bg-slate-50 rounded border text-xs text-slate-600 flex flex-wrap gap-3">
                    {selected.up_front_cost > 0 && <span>Device: ${selected.up_front_cost.toFixed(2)}</span>}
                    {selected.shipping_cost > 0 && <span>Shipping: ${selected.shipping_cost.toFixed(2)}</span>}
                    {selected.monthly_cost > 0 && <span>Monthly: ${selected.monthly_cost.toFixed(2)}/mo</span>}
                    {selected.metrics?.length > 0 && (
                      <span>Measures: {selected.metrics.map((m: any) => m.primary_display_name || m.name).join(", ")}</span>
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <Label className="text-xs font-medium">Gateway</Label>
              <Select value={orderForm.hardwareUuid || "__new__"} onValueChange={(v) => setOrderForm(prev => ({ ...prev, hardwareUuid: v === "__new__" ? "" : v }))}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Ship with new gateway" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__new__">Ship with new gateway</SelectItem>
                  {existingGateways.map((gw) => (
                    <SelectItem key={gw} value={gw}>Use existing gateway: {gw}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="border-t pt-4">
              <div className="flex items-center justify-between mb-3">
                <Label className="text-xs font-medium">Shipping Address (for drop-ship to patient)</Label>
                <Button variant="ghost" size="sm" className="text-xs h-6" onClick={prefillShipping}>
                  Use Patient Address
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <Label className="text-[10px] text-slate-400">Name</Label>
                  <Input className="mt-0.5 h-8 text-sm" value={orderForm.shippingName} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingName: e.target.value }))} />
                </div>
                <div className="col-span-2">
                  <Label className="text-[10px] text-slate-400">Address</Label>
                  <Input className="mt-0.5 h-8 text-sm" value={orderForm.shippingAddress} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingAddress: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-[10px] text-slate-400">City</Label>
                  <Input className="mt-0.5 h-8 text-sm" value={orderForm.shippingCity} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingCity: e.target.value }))} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[10px] text-slate-400">State</Label>
                    <Input className="mt-0.5 h-8 text-sm" maxLength={2} value={orderForm.shippingState} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingState: e.target.value.toUpperCase() }))} />
                  </div>
                  <div>
                    <Label className="text-[10px] text-slate-400">ZIP</Label>
                    <Input className="mt-0.5 h-8 text-sm" maxLength={10} value={orderForm.shippingZip} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingZip: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <Label className="text-[10px] text-slate-400">Phone</Label>
                  <Input className="mt-0.5 h-8 text-sm" value={orderForm.shippingPhone} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingPhone: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-[10px] text-slate-400">Email</Label>
                  <Input className="mt-0.5 h-8 text-sm" value={orderForm.shippingEmail} onChange={(e) => setOrderForm(prev => ({ ...prev, shippingEmail: e.target.value }))} />
                </div>
              </div>
              <div className="flex items-center gap-4 mt-3 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={orderForm.requireSignature} onChange={(e) => setOrderForm(prev => ({ ...prev, requireSignature: e.target.checked }))} className="rounded border-slate-300" />
                  Require signature
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={orderForm.shipGatewayOnly} onChange={(e) => setOrderForm(prev => ({ ...prev, shipGatewayOnly: e.target.checked }))} className="rounded border-slate-300" />
                  Ship gateway only
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" size="sm" onClick={() => setRpmSection("devices")}>Cancel</Button>
              <Button
                size="sm"
                className="bg-blue-600 hover:bg-blue-700"
                onClick={handleOrderSubmit}
                disabled={orderMutation.isPending || !orderForm.deviceTypeName}
              >
                {orderMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Truck className="w-3.5 h-3.5 mr-1" />}
                Submit Order
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {rpmSection === "orders" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Package className="w-4 h-4 text-blue-600" /> Order History
              {bulkOrders && <span className="text-xs text-slate-400 font-normal">({bulkOrders.count} orders)</span>}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {ordersLoading && (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-4 h-4 animate-spin text-blue-500 mr-2" />
                <span className="text-sm text-slate-500">Loading orders...</span>
              </div>
            )}
            {!ordersLoading && bulkOrders?.results?.length > 0 && (
              <div className="space-y-2">
                {bulkOrders.results.map((order: any) => {
                  const statusColors: Record<string, string> = {
                    "Delivered": "bg-green-50 text-green-700 border-green-200",
                    "Shipped": "bg-blue-50 text-blue-700 border-blue-200",
                    "Pending": "bg-amber-50 text-amber-700 border-amber-200",
                    "Requested": "bg-purple-50 text-purple-700 border-purple-200",
                  };
                  const displayStatus = shippingStatusLabels[order.shipping_status] || order.shipping_status;
                  const statusCls = statusColors[displayStatus] || "bg-slate-50 text-slate-600 border-slate-200";
                  return (
                    <div key={order.id} className="border rounded-lg p-3">
                      <div className="flex items-start justify-between mb-2">
                        <div>
                          <p className="text-sm font-semibold">Order #{order.order_number}</p>
                          <p className="text-[10px] text-slate-400">{new Date(order.created).toLocaleDateString()}</p>
                        </div>
                        <Badge variant="outline" className={`text-[10px] ${statusCls}`}>{displayStatus}</Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {order.contents?.map((c: any, i: number) => (
                          <span key={i} className="text-[11px] bg-slate-100 rounded px-1.5 py-0.5">
                            {c.quantity}x {c.name}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-slate-500">
                        <span>{order.shipping_name}</span>
                        <span>{order.shipping_city}, {order.shipping_state}</span>
                        {order.shipping_tracking_link && (
                          <a href={order.shipping_tracking_link} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline flex items-center gap-0.5">
                            <Truck className="w-3 h-3" /> Track
                          </a>
                        )}
                        {order.delivered_on && (
                          <span className="text-green-600">Delivered {new Date(order.delivered_on).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {!ordersLoading && (!bulkOrders?.results || bulkOrders.results.length === 0) && (
              <div className="text-center py-6">
                <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-400">No orders found</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={!!replacingDevice} onOpenChange={(open) => !open && setReplacingDevice(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Replace className="w-4 h-4 text-blue-600" />
              Replace: {replacingDevice?.device?.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Reason for Replacement</Label>
              <Input className="mt-0.5 h-8 text-sm" placeholder="e.g., Device malfunction" value={replaceForm.reason} onChange={(e) => setReplaceForm(prev => ({ ...prev, reason: e.target.value }))} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Ship To</Label>
              <Button variant="ghost" size="sm" className="text-xs h-6" onClick={prefillReplaceShipping}>
                Use Patient Address
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2">
                <Label className="text-[10px] text-slate-400">Name</Label>
                <Input className="mt-0.5 h-8 text-sm" value={replaceForm.shippingName} onChange={(e) => setReplaceForm(prev => ({ ...prev, shippingName: e.target.value }))} />
              </div>
              <div className="col-span-2">
                <Label className="text-[10px] text-slate-400">Address</Label>
                <Input className="mt-0.5 h-8 text-sm" value={replaceForm.shippingAddress} onChange={(e) => setReplaceForm(prev => ({ ...prev, shippingAddress: e.target.value }))} />
              </div>
              <div>
                <Label className="text-[10px] text-slate-400">City</Label>
                <Input className="mt-0.5 h-8 text-sm" value={replaceForm.shippingCity} onChange={(e) => setReplaceForm(prev => ({ ...prev, shippingCity: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] text-slate-400">State</Label>
                  <Input className="mt-0.5 h-8 text-sm" maxLength={2} value={replaceForm.shippingState} onChange={(e) => setReplaceForm(prev => ({ ...prev, shippingState: e.target.value.toUpperCase() }))} />
                </div>
                <div>
                  <Label className="text-[10px] text-slate-400">ZIP</Label>
                  <Input className="mt-0.5 h-8 text-sm" maxLength={10} value={replaceForm.shippingZip} onChange={(e) => setReplaceForm(prev => ({ ...prev, shippingZip: e.target.value }))} />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" size="sm" onClick={() => setReplacingDevice(null)}>Cancel</Button>
              <Button
                size="sm"
                className="bg-blue-600 hover:bg-blue-700"
                onClick={handleReplaceSubmit}
                disabled={replaceMutation.isPending}
              >
                {replaceMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Replace className="w-3.5 h-3.5 mr-1" />}
                Submit Replacement
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </TabsContent>
  );
}

function InsuranceTab({ insurance }: any) {
  return (
    <TabsContent value="insurance" className="mt-4 space-y-4">
      <Card className="bg-slate-50/50">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-600" /> Insurance Coverage
            <span className="text-xs text-slate-400 font-normal">({insurance?.length || 0})</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {insurance?.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {insurance.map((ins: any) => (
                <div key={ins.id} className="bg-white rounded-lg border p-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="font-semibold text-sm">{ins.payerName || "Unknown Payer"}</p>
                    <Badge variant="outline" className="text-[10px]">{ins.insuranceType || "Primary"}</Badge>
                  </div>
                  {ins.planName && <p className="text-xs text-slate-500 mb-2">{ins.planName}</p>}
                  <div className="grid grid-cols-2 gap-3">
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
                        <p className="text-[10px] text-slate-400 uppercase">Coverage</p>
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
                    {ins.terminationDate && (
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase">Termination</p>
                        <p className="text-xs font-medium">{ins.terminationDate}</p>
                      </div>
                    )}
                    {ins.copay && (
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase">Copay</p>
                        <p className="text-xs font-medium">{ins.copay}</p>
                      </div>
                    )}
                    {ins.deductible && (
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase">Deductible</p>
                        <p className="text-xs font-medium">{ins.deductible}</p>
                      </div>
                    )}
                    {ins.status && (
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase">Status</p>
                        <p className="text-xs font-medium capitalize">{ins.status}</p>
                      </div>
                    )}
                    {ins.payerId && (
                      <div>
                        <p className="text-[10px] text-slate-400 uppercase">Payer ID</p>
                        <p className="text-xs font-medium">{ins.payerId}</p>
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
  );
}

function CarePlanDialog({ selectedCarePlan, onClose, statusBadge }: any) {
  const groupedByCondition = useMemo(() => {
    if (!selectedCarePlan?.items?.length) return {};
    const groups: Record<string, any[]> = {};
    selectedCarePlan.items.forEach((item: any) => {
      const key = item.conditionName || "Uncategorized";
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    });
    return groups;
  }, [selectedCarePlan]);

  const getStatusLabel = (status: string) => {
    const map: Record<string, { label: string; cls: string }> = {
      "completed": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "achieved": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "met": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "closed:met": { label: "Met", cls: "bg-green-50 text-green-700 border-green-200" },
      "active": { label: "Active", cls: "bg-blue-50 text-blue-700 border-blue-200" },
      "in-progress": { label: "In Progress", cls: "bg-amber-50 text-amber-700 border-amber-200" },
      "in_progress": { label: "In Progress", cls: "bg-amber-50 text-amber-700 border-amber-200" },
      "ongoing": { label: "Ongoing", cls: "bg-purple-50 text-purple-700 border-purple-200" },
      "pending": { label: "Active", cls: "bg-blue-50 text-blue-700 border-blue-200" },
    };
    return map[status?.toLowerCase()] || { label: status || "Active", cls: "bg-blue-50 text-blue-700 border-blue-200" };
  };

  return (
    <Dialog open={!!selectedCarePlan} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-blue-600" />
            {selectedCarePlan?.title}
          </DialogTitle>
        </DialogHeader>
        {selectedCarePlan && (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
            <div className="flex items-center gap-3 text-sm">
              {statusBadge(selectedCarePlan.status)}
              <span className="text-slate-400">|</span>
              <span className="text-xs text-slate-500 flex items-center gap-1">
                <Clock className="w-3 h-3" />
                Created {selectedCarePlan.createdAt ? new Date(selectedCarePlan.createdAt).toLocaleDateString() : "—"}
              </span>
            </div>

            {Object.keys(groupedByCondition).length > 0 ? (
              Object.entries(groupedByCondition).map(([condName, items]) => {
                const goals = (items as any[]).filter((i: any) => i.itemType === "goal");
                const interventions = (items as any[]).filter((i: any) => i.itemType === "intervention");
                const barriers = (items as any[]).filter((i: any) => i.itemType === "barrier");
                const other = (items as any[]).filter((i: any) => !["goal", "intervention", "barrier"].includes(i.itemType));

                const renderSection = (sectionItems: any[], label: string, headingCls: string, Icon: any) => {
                  if (sectionItems.length === 0) return null;
                  return (
                    <div className="mt-2">
                      <h5 className={`text-xs font-semibold uppercase mb-1 flex items-center gap-1 ${headingCls}`}>
                        <Icon className="w-3.5 h-3.5" /> {label}
                      </h5>
                      <div className="space-y-1">
                        {sectionItems.map((item: any) => {
                          const st = getStatusLabel(item.status);
                          const isComplete = ["completed", "achieved", "closed:met"].includes(item.status?.toLowerCase());
                          return (
                            <div key={item.id} className={`rounded-lg border px-3 py-2 ${isComplete ? "bg-green-50/50 border-green-200" : "bg-slate-50"}`}>
                              <div className="flex items-start gap-2">
                                {isComplete ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                                ) : (
                                  <CircleDot className="w-3.5 h-3.5 text-slate-300 mt-0.5 shrink-0" />
                                )}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className={`text-sm ${isComplete ? "line-through text-slate-400" : "text-slate-700"}`}>{item.description}</p>
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${st.cls}`}>{st.label}</span>
                                  </div>
                                  {(item.targetDate || item.completedAt) && (
                                    <div className="flex items-center gap-3 mt-1 flex-wrap">
                                      {item.targetDate && <span className="text-xs text-slate-400 flex items-center gap-1"><Calendar className="w-3 h-3" /> Target: {item.targetDate}</span>}
                                      {item.completedAt && <span className="text-xs text-green-600">Completed: {new Date(item.completedAt).toLocaleDateString()}</span>}
                                    </div>
                                  )}
                                  {item.notes && <p className="text-xs text-slate-500 mt-1 italic">{item.notes}</p>}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                };

                return (
                  <div key={condName} className="border rounded-lg p-3">
                    <h4 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <Activity className="w-4 h-4 text-blue-600" /> {condName}
                    </h4>
                    {renderSection(goals, "Goals", "text-blue-700", Target)}
                    {renderSection(interventions, "Interventions", "text-purple-700", Activity)}
                    {renderSection(barriers, "Barriers", "text-orange-700", AlertTriangle)}
                    {renderSection(other, "Other", "text-slate-700", FileText)}
                  </div>
                );
              })
            ) : (
              <div className="text-center py-8 bg-slate-50 rounded-lg border border-dashed">
                <Target className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-400">No goals or items synced yet</p>
                <p className="text-xs text-slate-400 mt-1">Run a ThoroughCare sync to pull in goals, interventions, and barriers</p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>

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

function SeverityBadge({ severity }: { severity: string }) {
  const cls = severity === "severe" || severity === "high"
    ? "bg-red-50 text-red-600 border border-red-200"
    : severity === "moderate"
    ? "bg-yellow-50 text-yellow-700 border border-yellow-200"
    : "bg-slate-50 text-slate-500 border border-slate-200";
  return <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${cls}`}>{severity}</span>;
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="text-center py-6">
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}
