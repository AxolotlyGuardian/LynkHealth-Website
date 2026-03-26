import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { adminFetch } from "@/lib/admin-auth";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import {
  Activity, CheckCircle, XCircle, AlertTriangle, ChevronUp, ChevronDown,
  Minus, Download, Flag, UserCheck, Search, RefreshCw
} from "lucide-react";

interface RpmPatientRow {
  patientId: number;
  firstName: string;
  lastName: string;
  mrn: string | null;
  dob: string | null;
  clinicName: string | null;
  careManagerName: string | null;
  enrollmentId: number;
  enrolledAt: string;
  latestBpSystolic: number | null;
  latestBpDiastolic: number | null;
  latestReadingAt: string | null;
  withinLast24h: boolean;
  withinLast48h: boolean;
  withinLast7d: boolean;
  controlStatus: "controlled" | "poorly_controlled" | "needs_followup";
  trend: "improving" | "stable" | "worsening";
}

interface RpmCoordinatorData {
  patients: RpmPatientRow[];
  total: number;
}

function ControlBadge({ status }: { status: RpmPatientRow["controlStatus"] }) {
  if (status === "controlled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 border border-green-200">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
        Controlled
      </span>
    );
  }
  if (status === "poorly_controlled") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700 border border-amber-200">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
        Poorly Controlled
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 border border-red-200">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
      Needs Follow-Up
    </span>
  );
}

function TrendIcon({ trend }: { trend: RpmPatientRow["trend"] }) {
  if (trend === "improving") return <ChevronUp className="w-4 h-4 text-green-500" />;
  if (trend === "worsening") return <ChevronDown className="w-4 h-4 text-red-500" />;
  return <Minus className="w-4 h-4 text-slate-400" />;
}

function ComplianceIcon({ ok }: { ok: boolean }) {
  if (ok) return <CheckCircle className="w-4 h-4 text-green-500" />;
  return <XCircle className="w-4 h-4 text-red-400" />;
}

function rowBg(status: RpmPatientRow["controlStatus"]) {
  if (status === "controlled") return "hover:bg-green-50 border-l-2 border-l-green-300";
  if (status === "poorly_controlled") return "hover:bg-amber-50 border-l-2 border-l-amber-400";
  return "hover:bg-red-50 border-l-2 border-l-red-400";
}

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" });
}

function fmtDateTime(iso: string | null) {
  if (!iso) return "No reading";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 3600000;
  if (diff < 1) return "< 1 hr ago";
  if (diff < 24) return `${Math.floor(diff)}h ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function exportToCSV(patients: RpmPatientRow[]) {
  const headers = [
    "Patient Name", "MRN", "DOB", "Clinic", "Care Manager",
    "Latest BP (Sys/Dia)", "Last Reading", "Within 24h", "Within 48h", "Within 7 Days",
    "Control Status", "30-Day Trend", "Enrolled Date"
  ];
  const rows = patients.map(p => [
    `${p.lastName}, ${p.firstName}`,
    p.mrn || "",
    p.dob || "",
    p.clinicName || "",
    p.careManagerName || "",
    (p.latestBpSystolic && p.latestBpDiastolic) ? `${p.latestBpSystolic}/${p.latestBpDiastolic}` : "",
    p.latestReadingAt ? new Date(p.latestReadingAt).toLocaleDateString() : "",
    p.withinLast24h ? "Yes" : "No",
    p.withinLast48h ? "Yes" : "No",
    p.withinLast7d ? "Yes" : "No",
    p.controlStatus.replace(/_/g, " "),
    p.trend,
    p.enrolledAt ? new Date(p.enrolledAt).toLocaleDateString() : "",
  ]);

  const csvContent = [
    headers.join(","),
    ...rows.map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(",")),
  ].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `rpm-coordinator-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function RpmCoordinator() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const { data, isLoading, error, refetch, isFetching } = useQuery<RpmCoordinatorData>({
    queryKey: ["/api/clinical/rpm-coordinator"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/rpm-coordinator");
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const flagMutation = useMutation({
    mutationFn: async ({ patientId, flagType }: { patientId: number; flagType: "cm" | "provider" }) => {
      const res = await adminFetch("/api/clinical/rpm-coordinator/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId, flagType }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (_, { flagType }) => {
      toast({
        title: flagType === "cm" ? "Flagged for Care Manager" : "Flagged for Provider",
        description: "A task has been created and assigned.",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/tasks"] });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message || "Failed to create flag.", variant: "destructive" });
    },
  });

  const patients = data?.patients ?? [];

  const filtered = patients.filter(p => {
    const matchesSearch = !search || [p.firstName, p.lastName, p.mrn || "", p.clinicName || ""].some(
      f => f.toLowerCase().includes(search.toLowerCase())
    );
    const matchesStatus = statusFilter === "all" || p.controlStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const counts = {
    controlled: patients.filter(p => p.controlStatus === "controlled").length,
    poorly_controlled: patients.filter(p => p.controlStatus === "poorly_controlled").length,
    needs_followup: patients.filter(p => p.controlStatus === "needs_followup").length,
    no_reading_7d: patients.filter(p => !p.withinLast7d).length,
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Activity className="w-6 h-6 text-blue-600" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">RPM Coordinator Dashboard</h1>
            <p className="text-sm text-slate-500">Reading compliance, control status, and quick actions for all RPM-enrolled patients</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8 text-xs gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={patients.length === 0}
            onClick={() => exportToCSV(filtered)}
            className="h-8 text-xs gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card
          className={`cursor-pointer transition-shadow ${statusFilter === "controlled" ? "ring-2 ring-green-400" : ""}`}
          onClick={() => setStatusFilter(statusFilter === "controlled" ? "all" : "controlled")}
        >
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-green-50"><CheckCircle className="w-5 h-5 text-green-600" /></div>
            <div>
              <p className="text-xs text-slate-500">Controlled</p>
              <p className="text-2xl font-bold text-green-700">{counts.controlled}</p>
            </div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-shadow ${statusFilter === "poorly_controlled" ? "ring-2 ring-amber-400" : ""}`}
          onClick={() => setStatusFilter(statusFilter === "poorly_controlled" ? "all" : "poorly_controlled")}
        >
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-50"><AlertTriangle className="w-5 h-5 text-amber-500" /></div>
            <div>
              <p className="text-xs text-slate-500">Poorly Controlled</p>
              <p className="text-2xl font-bold text-amber-700">{counts.poorly_controlled}</p>
            </div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-shadow ${statusFilter === "needs_followup" ? "ring-2 ring-red-400" : ""}`}
          onClick={() => setStatusFilter(statusFilter === "needs_followup" ? "all" : "needs_followup")}
        >
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-50"><XCircle className="w-5 h-5 text-red-500" /></div>
            <div>
              <p className="text-xs text-slate-500">Needs Follow-Up</p>
              <p className="text-2xl font-bold text-red-700">{counts.needs_followup}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-slate-100"><Activity className="w-5 h-5 text-slate-500" /></div>
            <div>
              <p className="text-xs text-slate-500">No Reading (7d)</p>
              <p className="text-2xl font-bold text-slate-700">{counts.no_reading_7d}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <Input
            placeholder="Search patients..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 h-8 w-48 text-xs border-slate-200"
          />
        </div>
        {statusFilter !== "all" && (
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setStatusFilter("all")}>
            Clear filter
          </Button>
        )}
        <span className="text-xs text-slate-400 ml-auto">{filtered.length} of {patients.length} patients</span>
      </div>

      {/* Patient Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-sm text-slate-400 animate-pulse text-center">Loading RPM patients...</div>
          ) : error ? (
            <div className="p-8 text-sm text-red-500 text-center">Failed to load RPM coordinator data.</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-sm text-slate-400 italic text-center">
              {patients.length === 0 ? "No RPM-enrolled patients found." : "No patients match your filter."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 uppercase tracking-wide text-[10px]">
                    <th className="text-left px-4 py-3 font-medium">Patient</th>
                    <th className="text-left px-3 py-3 font-medium">Control</th>
                    <th className="text-left px-3 py-3 font-medium">Latest BP</th>
                    <th className="text-left px-3 py-3 font-medium">Last Reading</th>
                    <th className="text-center px-3 py-3 font-medium">24h</th>
                    <th className="text-center px-3 py-3 font-medium">48h</th>
                    <th className="text-center px-3 py-3 font-medium">7d</th>
                    <th className="text-center px-3 py-3 font-medium">Trend</th>
                    <th className="text-left px-3 py-3 font-medium">Care Manager</th>
                    <th className="text-center px-3 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filtered.map(p => (
                    <tr key={p.patientId} className={`${rowBg(p.controlStatus)} transition-colors`}>
                      <td className="px-4 py-3">
                        <Link href={`/clinical/patients/${p.patientId}`}>
                          <span className="font-medium text-blue-600 hover:underline cursor-pointer block">
                            {p.lastName}, {p.firstName}
                          </span>
                        </Link>
                        {p.mrn && <span className="text-slate-400 font-mono text-[10px]">MRN: {p.mrn}</span>}
                        {p.clinicName && <span className="block text-slate-400 text-[10px]">{p.clinicName}</span>}
                      </td>
                      <td className="px-3 py-3">
                        <ControlBadge status={p.controlStatus} />
                      </td>
                      <td className="px-3 py-3 font-mono font-medium text-slate-700">
                        {p.latestBpSystolic && p.latestBpDiastolic
                          ? <span className={
                              p.latestBpSystolic >= 160 ? "text-red-600" :
                              p.latestBpSystolic >= 140 ? "text-amber-600" :
                              "text-green-700"
                            }>{p.latestBpSystolic}/{p.latestBpDiastolic}</span>
                          : <span className="text-slate-300">—</span>
                        }
                      </td>
                      <td className="px-3 py-3 text-slate-500">
                        {fmtDateTime(p.latestReadingAt)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <ComplianceIcon ok={p.withinLast24h} />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <ComplianceIcon ok={p.withinLast48h} />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <ComplianceIcon ok={p.withinLast7d} />
                      </td>
                      <td className="px-3 py-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <TrendIcon trend={p.trend} />
                          <span className={`text-[10px] font-medium capitalize ${
                            p.trend === "improving" ? "text-green-600" :
                            p.trend === "worsening" ? "text-red-500" :
                            "text-slate-400"
                          }`}>{p.trend}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {p.careManagerName ? (
                          <div className="flex items-center gap-1">
                            <UserCheck className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="text-slate-600 truncate max-w-24">{p.careManagerName}</span>
                          </div>
                        ) : (
                          <span className="text-slate-300">Unassigned</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1 justify-center">
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Flag for Care Manager"
                            disabled={flagMutation.isPending}
                            onClick={() => flagMutation.mutate({ patientId: p.patientId, flagType: "cm" })}
                            className="h-7 px-2 text-[10px] font-medium text-amber-600 hover:text-amber-700 hover:bg-amber-50 gap-1"
                          >
                            <Flag className="w-3 h-3" />
                            CM
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Flag for Provider"
                            disabled={flagMutation.isPending}
                            onClick={() => flagMutation.mutate({ patientId: p.patientId, flagType: "provider" })}
                            className="h-7 px-2 text-[10px] font-medium text-red-600 hover:text-red-700 hover:bg-red-50 gap-1"
                          >
                            <Flag className="w-3 h-3" />
                            MD
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-slate-500">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-green-500" />
          <span>Controlled (BP &lt; 140/90)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-amber-400" />
          <span>Poorly Controlled (BP 140-159/90-99)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-red-400" />
          <span>Needs Follow-Up (BP ≥ 160/100 or no readings)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <ChevronUp className="w-3 h-3 text-green-500" />
          <span>Improving trend (30-day BP)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <ChevronDown className="w-3 h-3 text-red-500" />
          <span>Worsening trend (30-day BP)</span>
        </div>
      </div>
    </div>
  );
}
