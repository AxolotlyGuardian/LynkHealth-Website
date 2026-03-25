import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  BarChart3,
  PhoneOff,
  AlertTriangle,
  Calendar,
  Users,
  TrendingDown,
  CheckCircle2,
  XCircle,
  Clock,
  Filter,
  RefreshCw,
  FileText,
  ClipboardList,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useLocation } from "wouter";
import { getAdminUser } from "@/lib/admin-auth";

type ReportTab = "no-followup" | "cm-activity" | "comm-risk" | "weekly-report" | "prn-queue";

interface NoFollowupPatient {
  id: number;
  firstName: string;
  lastName: string;
  careManagerName: string | null;
  assignedCareManagerId: number | null;
  practiceId: number;
  lastContactDate: string | null;
}

interface CmActivityRow {
  userId: number;
  name: string;
  email: string;
  totalCalls: number;
  successfulCalls: number;
  unsuccessfulCalls: number;
  avgDurationSeconds: number;
  callsByDay: Record<string, number>;
  flagged2to4pm: boolean;
  maxGapDays: number;
  windowLabel: string;
}

interface CommRiskPatient {
  id: number;
  firstName: string;
  lastName: string;
  careManagerName: string | null;
  assignedCareManagerId: number | null;
  practiceId: number;
  lastSuccessfulContactDate: string | null;
  daysSinceContact: number | null;
}

interface WeeklyReport {
  generatedAt: string;
  weekOf: string;
  totalAtRisk: number;
  patients: CommRiskPatient[];
}

interface PrnQueueEntry {
  id: number;
  patientId: number;
  patientName: string | null;
  submittedByName: string | null;
  status: string;
  totalCallAttempts: number;
  successfulCallAttempts: number;
  daysSinceLastContact: number | null;
  emergencyContactAttempted: boolean;
  lastSuccessfulContactDate: string | null;
  commHistorySummary: string | null;
  createdAt: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
}

function formatDate(d: string | null) {
  if (!d) return "Never";
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function fmtDuration(secs: number) {
  if (!secs) return "—";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}m ${s}s`;
}

function DaysAgo({ days }: { days: number | null }) {
  if (days === null) return <Badge className="bg-red-100 text-red-700">Never contacted</Badge>;
  if (days >= 90) return <Badge className="bg-red-100 text-red-700">{days} days ago</Badge>;
  if (days >= 60) return <Badge className="bg-orange-100 text-orange-700">{days} days ago</Badge>;
  return <Badge className="bg-amber-100 text-amber-700">{days} days ago</Badge>;
}

export default function AdminReports() {
  const user = getAdminUser();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const [tab, setTab] = useState<ReportTab>("no-followup");
  const [selectedPatients, setSelectedPatients] = useState<Set<number>>(new Set());
  const [activityDays, setActivityDays] = useState("30");
  const [cmFilter, setCmFilter] = useState("all");

  const isAdminRole = user?.role === "super_admin" || user?.role === "admin";
  if (!isAdminRole) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-400">
        <AlertTriangle className="h-12 w-12 mb-3 text-amber-400" />
        <p className="text-lg font-semibold">Access Restricted</p>
        <p className="text-sm mt-1">Admin reports are only available to Admin and Super Admin users.</p>
      </div>
    );
  }

  const { data: noFollowup, isLoading: noFollowupLoading, refetch: refetchNoFollowup } = useQuery<NoFollowupPatient[]>({
    queryKey: ["/api/clinical/reports/no-followup"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/reports/no-followup");
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    enabled: tab === "no-followup",
  });

  const { data: cmActivity, isLoading: cmActivityLoading, refetch: refetchCmActivity } = useQuery<CmActivityRow[]>({
    queryKey: ["/api/clinical/reports/cm-call-activity", activityDays],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/reports/cm-call-activity?days=${activityDays}`);
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    enabled: tab === "cm-activity",
  });

  const { data: commRisk, isLoading: commRiskLoading, refetch: refetchCommRisk } = useQuery<CommRiskPatient[]>({
    queryKey: ["/api/clinical/reports/comm-risk-patients", cmFilter],
    queryFn: async () => {
      const params = cmFilter !== "all" ? `?cmId=${cmFilter}` : "";
      const res = await adminFetch(`/api/clinical/reports/comm-risk-patients${params}`);
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    enabled: tab === "comm-risk",
  });

  const { data: weeklyReport, isLoading: weeklyLoading, refetch: refetchWeekly } = useQuery<WeeklyReport>({
    queryKey: ["/api/clinical/reports/weekly-comm-risk"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/reports/weekly-comm-risk");
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    enabled: tab === "weekly-report",
  });

  const { data: prnQueue, isLoading: prnQueueLoading, refetch: refetchPrnQueue } = useQuery<PrnQueueEntry[]>({
    queryKey: ["/api/clinical/prn-queue"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/prn-queue");
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    enabled: tab === "prn-queue",
  });

  const bulkAssignMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch("/api/clinical/reports/no-followup/bulk-assign", {
        method: "POST",
        body: JSON.stringify({ patientIds: Array.from(selectedPatients), dueDate: null }),
      });
      if (!res.ok) throw new Error("Failed to assign");
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Follow-ups assigned", description: `Created ${data.created} tasks for selected patients.` });
      setSelectedPatients(new Set());
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/reports/no-followup"] });
    },
    onError: () => {
      toast({ title: "Error", description: "Failed to assign follow-ups.", variant: "destructive" });
    },
  });

  const tabs: { key: ReportTab; label: string; icon: any }[] = [
    { key: "no-followup", label: "No Follow-up Scheduled", icon: Calendar },
    { key: "cm-activity", label: "CM Call Activity", icon: BarChart3 },
    { key: "comm-risk", label: "Communication Risk (60+ days)", icon: AlertTriangle },
    { key: "weekly-report", label: "Weekly Report", icon: FileText },
    { key: "prn-queue", label: "PRN Queue", icon: ClipboardList },
  ];

  const togglePatient = (id: number) => {
    const next = new Set(selectedPatients);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedPatients(next);
  };

  const toggleAll = () => {
    if (!noFollowup) return;
    if (selectedPatients.size === noFollowup.length) {
      setSelectedPatients(new Set());
    } else {
      setSelectedPatients(new Set(noFollowup.map(p => p.id)));
    }
  };

  const uniqueCMs = Array.from(
    new Map((commRisk || []).filter(p => p.assignedCareManagerId).map(p => [p.assignedCareManagerId, p.careManagerName])).entries()
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-blue-600" />
          Admin Reports
        </h1>
        <p className="text-sm text-slate-500 mt-1">Operational oversight and communication risk monitoring</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors border ${
                tab === t.key
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === "no-followup" && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Calendar className="h-5 w-5 text-blue-600" />
                Patients with No Follow-up Scheduled
              </CardTitle>
              <div className="flex items-center gap-2">
                {selectedPatients.size > 0 && (
                  <Button
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                    onClick={() => bulkAssignMutation.mutate()}
                    disabled={bulkAssignMutation.isPending}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1" />
                    Assign Follow-up ({selectedPatients.size})
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => refetchNoFollowup()}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <p className="text-sm text-slate-500">Active patients with no upcoming scheduled events. Select patients to bulk-assign follow-up tasks.</p>
          </CardHeader>
          <CardContent>
            {noFollowupLoading ? (
              <div className="space-y-2">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : !noFollowup || noFollowup.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <CheckCircle2 className="h-10 w-10 mx-auto mb-2 text-green-400" />
                <p className="font-medium">All active patients have scheduled follow-ups</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left">
                      <th className="py-2 pr-3 w-8">
                        <Checkbox
                          checked={selectedPatients.size === noFollowup.length && noFollowup.length > 0}
                          onCheckedChange={toggleAll}
                        />
                      </th>
                      <th className="py-2 pr-3 font-semibold text-slate-600">Patient</th>
                      <th className="py-2 pr-3 font-semibold text-slate-600">Assigned CM</th>
                      <th className="py-2 pr-3 font-semibold text-slate-600">Last Contact</th>
                      <th className="py-2 font-semibold text-slate-600">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {noFollowup.map(p => (
                      <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <Checkbox
                            checked={selectedPatients.has(p.id)}
                            onCheckedChange={() => togglePatient(p.id)}
                          />
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">{p.firstName} {p.lastName}</td>
                        <td className="py-2.5 pr-3 text-slate-500">{p.careManagerName || "Unassigned"}</td>
                        <td className="py-2.5 pr-3 text-slate-500">{formatDate(p.lastContactDate)}</td>
                        <td className="py-2.5">
                          <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-700 h-7 text-xs" onClick={() => navigate(`/clinical/patients/${p.id}`)}>
                            View Chart
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-slate-400 mt-3">{noFollowup.length} patients with no scheduled follow-up</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "cm-activity" && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <BarChart3 className="h-5 w-5 text-blue-600" />
                CM Call Activity Report
              </CardTitle>
              <div className="flex items-center gap-2">
                <Select value={activityDays} onValueChange={setActivityDays}>
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">Last 7 days</SelectItem>
                    <SelectItem value="14">Last 14 days</SelectItem>
                    <SelectItem value="30">Last 30 days</SelectItem>
                    <SelectItem value="60">Last 60 days</SelectItem>
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" onClick={() => refetchCmActivity()}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <p className="text-sm text-slate-500">Calls per CM, outcomes, and pattern flags (e.g., no calls during 2–4 PM for 5+ consecutive days).</p>
          </CardHeader>
          <CardContent>
            {cmActivityLoading ? (
              <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
            ) : !cmActivity || cmActivity.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <Users className="h-10 w-10 mx-auto mb-2" />
                <p>No care coordinator data found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left">
                      <th className="py-2 pr-4 font-semibold text-slate-600">Care Manager</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Total Calls</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Successful</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Unsuccessful</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Avg Duration</th>
                      <th className="py-2 font-semibold text-slate-600">2–4 PM Flag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cmActivity.map(cm => (
                      <tr key={cm.userId} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">{cm.name}</div>
                          <div className="text-xs text-slate-400">{cm.email}</div>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="font-semibold text-slate-700">{cm.totalCalls}</span>
                        </td>
                        <td className="py-3 pr-4">
                          <span className="text-green-600 font-medium">{cm.successfulCalls}</span>
                          {cm.totalCalls > 0 && (
                            <span className="text-xs text-slate-400 ml-1">({Math.round(cm.successfulCalls / cm.totalCalls * 100)}%)</span>
                          )}
                        </td>
                        <td className="py-3 pr-4">
                          <span className="text-red-500 font-medium">{cm.unsuccessfulCalls}</span>
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{fmtDuration(cm.avgDurationSeconds)}</td>
                        <td className="py-3">
                          {cm.flagged2to4pm ? (
                            <Badge className="bg-red-100 text-red-700 gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              {cm.maxGapDays}+ day gap
                            </Badge>
                          ) : (
                            <Badge className="bg-green-100 text-green-700 gap-1">
                              <CheckCircle2 className="h-3 w-3" />
                              OK
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-slate-400 mt-3">
                  "2–4 PM Flag" is triggered when a CM has no calls logged in the 2–4 PM window for 5+ consecutive days.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "comm-risk" && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <CardTitle className="flex items-center gap-2 text-lg">
                <AlertTriangle className="h-5 w-5 text-orange-500" />
                Patients with No Successful Contact in 60+ Days
              </CardTitle>
              <div className="flex items-center gap-2">
                <Select value={cmFilter} onValueChange={setCmFilter}>
                  <SelectTrigger className="h-8 w-40 text-xs">
                    <SelectValue placeholder="Filter by CM" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All CMs</SelectItem>
                    {uniqueCMs.map(([id, name]) => (
                      <SelectItem key={String(id)} value={String(id)}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" onClick={() => refetchCommRisk()}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <p className="text-sm text-slate-500">Active patients who have had no successful contact in 60 or more days. Filterable by CM.</p>
          </CardHeader>
          <CardContent>
            {commRiskLoading ? (
              <div className="space-y-2">{[1,2,3,4,5].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : !commRisk || commRisk.length === 0 ? (
              <div className="text-center py-12 text-slate-400">
                <CheckCircle2 className="h-10 w-10 mx-auto mb-2 text-green-400" />
                <p className="font-medium">No high-risk patients found</p>
                <p className="text-sm">All patients have recent successful contact</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-left">
                      <th className="py-2 pr-4 font-semibold text-slate-600">Patient</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Assigned CM</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Last Successful Contact</th>
                      <th className="py-2 pr-4 font-semibold text-slate-600">Days Without Contact</th>
                      <th className="py-2 font-semibold text-slate-600">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commRisk.map(p => (
                      <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50">
                        <td className="py-2.5 pr-4 font-medium text-slate-900">{p.firstName} {p.lastName}</td>
                        <td className="py-2.5 pr-4 text-slate-500">{p.careManagerName || "Unassigned"}</td>
                        <td className="py-2.5 pr-4 text-slate-500">{formatDate(p.lastSuccessfulContactDate)}</td>
                        <td className="py-2.5 pr-4"><DaysAgo days={p.daysSinceContact} /></td>
                        <td className="py-2.5">
                          <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-700 h-7 text-xs" onClick={() => navigate(`/clinical/patients/${p.id}`)}>
                            View Chart
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-slate-400 mt-3">{commRisk.length} patients at communication risk</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "weekly-report" && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <FileText className="h-5 w-5 text-blue-600" />
                  Weekly Communication Risk Report
                </CardTitle>
                <Button variant="outline" size="sm" onClick={() => refetchWeekly()}>
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {weeklyLoading ? (
                <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-8 w-full" />)}</div>
              ) : weeklyReport ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-4">
                    <div className="bg-slate-50 rounded-lg p-4 flex-1 min-w-[180px]">
                      <p className="text-xs text-slate-500 font-medium">Generated</p>
                      <p className="text-sm font-semibold text-slate-900 mt-1">{weeklyReport.weekOf}</p>
                    </div>
                    <div className="bg-red-50 rounded-lg p-4 flex-1 min-w-[180px]">
                      <p className="text-xs text-red-600 font-medium">Patients at Risk</p>
                      <p className="text-3xl font-bold text-red-700 mt-1">{weeklyReport.totalAtRisk}</p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-100 text-left">
                          <th className="py-2 pr-4 font-semibold text-slate-600">Patient</th>
                          <th className="py-2 pr-4 font-semibold text-slate-600">Assigned CM</th>
                          <th className="py-2 pr-4 font-semibold text-slate-600">Last Successful Contact</th>
                          <th className="py-2 font-semibold text-slate-600">Days at Risk</th>
                        </tr>
                      </thead>
                      <tbody>
                        {weeklyReport.patients.map(p => (
                          <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer" onClick={() => navigate(`/clinical/patients/${p.id}`)}>
                            <td className="py-2.5 pr-4 font-medium text-slate-900">{p.firstName} {p.lastName}</td>
                            <td className="py-2.5 pr-4 text-slate-500">{p.careManagerName || "Unassigned"}</td>
                            <td className="py-2.5 pr-4 text-slate-500">{formatDate(p.lastSuccessfulContactDate)}</td>
                            <td className="py-2.5"><DaysAgo days={p.daysSinceContact} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "prn-queue" && (
        <div>
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-blue-500" />
                    PRN Review Queue
                  </CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">Patients referred for PRN (as-needed) status review</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => refetchPrnQueue()}>
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {prnQueueLoading ? (
                <div className="space-y-2">{[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
              ) : !prnQueue || prnQueue.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-slate-400">
                  <CheckCircle2 className="h-10 w-10 mb-2 text-emerald-400" />
                  <p className="text-sm font-medium">No patients in the PRN queue</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide">
                        <th className="py-2 pr-4 font-semibold text-slate-600">Patient</th>
                        <th className="py-2 pr-4 font-semibold text-slate-600">Submitted By</th>
                        <th className="py-2 pr-4 font-semibold text-slate-600">Status</th>
                        <th className="py-2 pr-4 font-semibold text-slate-600">Call Attempts</th>
                        <th className="py-2 pr-4 font-semibold text-slate-600">Days Since Contact</th>
                        <th className="py-2 pr-4 font-semibold text-slate-600">Emergency Contact</th>
                        <th className="py-2 font-semibold text-slate-600">Submitted</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prnQueue.map(entry => (
                        <tr key={entry.id} className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer" onClick={() => navigate(`/clinical/patients/${entry.patientId}`)}>
                          <td className="py-2.5 pr-4 font-medium text-blue-700">{entry.patientName || `Patient #${entry.patientId}`}</td>
                          <td className="py-2.5 pr-4 text-slate-500">{entry.submittedByName || "—"}</td>
                          <td className="py-2.5 pr-4">
                            <Badge className={entry.status === "pending" ? "bg-amber-100 text-amber-700 border-amber-200" : entry.status === "reviewed" ? "bg-blue-100 text-blue-700 border-blue-200" : "bg-emerald-100 text-emerald-700 border-emerald-200"}>
                              {entry.status}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-4 text-slate-600">{entry.successfulCallAttempts}/{entry.totalCallAttempts}</td>
                          <td className="py-2.5 pr-4"><DaysAgo days={entry.daysSinceLastContact} /></td>
                          <td className="py-2.5 pr-4">
                            {entry.emergencyContactAttempted ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <XCircle className="h-4 w-4 text-red-400" />
                            )}
                          </td>
                          <td className="py-2.5 text-slate-500">{formatDate(entry.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
