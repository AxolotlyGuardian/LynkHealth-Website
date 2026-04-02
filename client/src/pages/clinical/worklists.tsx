import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import { adminFetch } from "@/lib/admin-auth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Search, Users, Clock, ChevronLeft, ChevronRight, Filter,
  CheckCircle2, AlertCircle, Phone, CalendarCheck, PhoneOff,
  PhoneMissed, PhoneCall, Calendar
} from "lucide-react";
import { WORKLIST_COLUMN_DEFAULTS } from "@shared/schema";
import type { WorklistColumnConfig } from "@shared/schema";

// TCM episode day helpers
function tcmEpisodeDay(enrolledAt: string): number {
  return Math.floor((Date.now() - new Date(enrolledAt).getTime()) / 86400000);
}

function tcmContactStatus(enrolledAt: string, lastContactDate?: string) {
  const day = tcmEpisodeDay(enrolledAt);
  const contacted = !!lastContactDate &&
    new Date(lastContactDate).getTime() >= new Date(enrolledAt).getTime();
  return { day, contacted };
}

function TcmCountdownCell({ enrolledAt, lastContactDate }: { enrolledAt: string; lastContactDate?: string }) {
  const { day, contacted } = tcmContactStatus(enrolledAt, lastContactDate);
  const twoDayMet = contacted && day <= 2;
  const sevenDayMet = day <= 7;

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
          day > 30 ? "bg-slate-100 text-slate-400" :
          day > 7 ? "bg-purple-100 text-purple-700" :
          "bg-blue-100 text-blue-700"
        }`}>Day {day}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <Phone className="w-3 h-3" />
        {twoDayMet ? (
          <span className="text-[10px] text-green-600 font-medium">2-day ✓</span>
        ) : day <= 2 ? (
          <span className="text-[10px] text-red-600 font-bold animate-pulse">2-day DUE</span>
        ) : (
          <span className="text-[10px] text-slate-400">{contacted ? "2-day late" : "No contact"}</span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <CalendarCheck className="w-3 h-3" />
        {sevenDayMet ? (
          <span className="text-[10px] text-amber-600 font-medium">{7 - day}d left</span>
        ) : (
          <span className="text-[10px] text-red-500 font-medium">7-day overdue</span>
        )}
      </div>
    </div>
  );
}

function CallStatusCell({ outcome, streak }: { outcome: string | null; streak: number }) {
  if (!outcome) return <span className="text-xs text-slate-300">—</span>;
  const configs: Record<string, { icon: any; color: string; label: string }> = {
    reached: { icon: PhoneCall, color: "text-green-600", label: "Reached" },
    no_answer: { icon: PhoneMissed, color: "text-amber-500", label: "No Answer" },
    voicemail: { icon: PhoneOff, color: "text-slate-400", label: "Voicemail" },
    busy: { icon: PhoneOff, color: "text-orange-500", label: "Busy" },
    wrong_number: { icon: PhoneOff, color: "text-red-400", label: "Wrong #" },
    disconnected: { icon: PhoneOff, color: "text-red-600", label: "Disconnected" },
    other: { icon: Phone, color: "text-slate-400", label: "Other" },
  };
  const cfg = configs[outcome] ?? configs.other;
  const Icon = cfg.icon;
  return (
    <div className="flex flex-col items-center gap-0.5">
      <div className={`flex items-center gap-1 ${cfg.color}`}>
        <Icon className="w-3.5 h-3.5" />
        <span className="text-[10px] font-medium">{cfg.label}</span>
      </div>
      {streak > 1 && outcome !== "reached" && (
        <span className="text-[9px] text-red-500 font-medium">{streak}× missed</span>
      )}
    </div>
  );
}

function DaysBadge({ days, thresholds }: { days: number | null; thresholds: [number, number] }) {
  if (days === null) return <span className="text-xs text-slate-300">—</span>;
  const [warn, danger] = thresholds;
  const color = days >= danger ? "text-red-600 font-semibold" : days >= warn ? "text-amber-600" : "text-green-600";
  return <span className={`text-xs font-mono ${color}`}>{days}d</span>;
}

const PROGRAMS = [
  { value: "all", label: "All Programs" },
  { value: "CCM", label: "Chronic Care Management" },
  { value: "PCM", label: "Principal Care Management" },
  { value: "BHI", label: "Behavioral Health Integration" },
  { value: "RPM", label: "Remote Patient Monitoring" },
  { value: "RTM", label: "Remote Therapeutic Monitoring" },
  { value: "TCM", label: "Transitional Care Management" },
  { value: "APCM", label: "Advanced Primary Care Management" },
  { value: "AWV", label: "Annual Wellness Visit" },
];

const MONTHLY_THRESHOLD = 20;

interface CallEngagement {
  daysSinceLastSuccessful: number | null;
  daysSinceLastAttempt: number | null;
  totalCallAttemptsMonth: number;
  unsuccessfulStreak: number;
  lastCallOutcome: string | null;
}

interface WorklistItem {
  enrollment: {
    id: number;
    patientId: number;
    programType: string;
    status: string;
    enrolledAt: string;
    minutesThisMonth?: number;
    lastContactDate?: string;
  };
  patient: {
    id: number;
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    mrn: string;
    riskLevel: string;
    riskScore?: number | null;
    engagementScore?: number | null;
    phone: string;
    careManagerName?: string;
  };
  callEngagement?: CallEngagement;
  nextFollowUpDate?: string | null;
}

export default function Worklists() {
  const [, params] = useRoute("/clinical/worklists/:programType");
  const [programFilter, setProgramFilter] = useState(params?.programType || "all");
  const [statusFilter, setStatusFilter] = useState("active");
  const [completionFilter, setCompletionFilter] = useState<"all" | "complete" | "incomplete">("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { setPage(1); }, [programFilter, statusFilter, debouncedSearch, completionFilter]);

  const { data, isLoading } = useQuery<{
    worklist: WorklistItem[];
    total: number;
    completeCount: number;
    incompleteCount: number;
    columnConfig?: WorklistColumnConfig;
  }>({
    queryKey: ["/api/clinical/worklists", programFilter, statusFilter, page, debouncedSearch, completionFilter],
    queryFn: async () => {
      const p = new URLSearchParams({ page: String(page), limit: "25", status: statusFilter });
      if (programFilter !== "all") p.set("programType", programFilter);
      if (debouncedSearch) p.set("search", debouncedSearch);
      if (completionFilter !== "all") p.set("completion", completionFilter);
      const res = await adminFetch(`/api/clinical/worklists?${p}`);
      return res.json();
    },
  });

  const worklist = data?.worklist || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 25);
  const completeCount = data?.completeCount || 0;
  const incompleteCount = data?.incompleteCount || 0;

  // Merge server config with defaults
  const cols: WorklistColumnConfig = {
    ...WORKLIST_COLUMN_DEFAULTS,
    ...(data?.columnConfig ?? {}),
  };

  const show = (key: keyof WorklistColumnConfig) => !!cols[key];

  const getMinuteBadge = (minutes?: number) => {
    if (minutes === undefined || minutes === null) return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-slate-100 text-slate-500">0 min</span>;
    if (minutes >= MONTHLY_THRESHOLD) {
      return (
        <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-green-100 text-green-700 flex items-center gap-1 w-fit">
          <CheckCircle2 className="w-3 h-3" /> {minutes} min
        </span>
      );
    }
    if (minutes >= 10) return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-amber-100 text-amber-700">{minutes} min</span>;
    return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-red-100 text-red-700">{minutes} min</span>;
  };

  const getCompletionBadge = (minutes?: number) => {
    const m = minutes || 0;
    if (m >= MONTHLY_THRESHOLD) {
      return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-green-600 text-white">Monthly Complete</span>;
    }
    const remaining = MONTHLY_THRESHOLD - m;
    return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">{remaining} min remaining</span>;
  };

  const getRiskBadge = (level: string) => {
    const colors: Record<string, string> = {
      low: "bg-green-100 text-green-700",
      medium: "bg-amber-100 text-amber-700",
      high: "bg-red-100 text-red-700",
    };
    return <span className={`rounded-full px-4 py-1.5 text-xs font-bold ${colors[level] || "bg-slate-100 text-slate-600"}`}>{level || "—"}</span>;
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, string> = {
      active: "bg-teal-100 text-teal-700",
      paused: "bg-amber-100 text-amber-700",
      completed: "bg-blue-100 text-blue-700",
      discharged: "bg-slate-100 text-slate-500",
    };
    return <span className={`rounded-full px-4 py-1.5 text-xs font-bold ${map[status] || "bg-slate-100 text-slate-600"}`}>{status}</span>;
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-headline font-bold text-slate-900">Program Worklists</h1>
          <p className="text-slate-500 text-sm mt-1">Manage enrolled patients by program</p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <div className="flex items-center gap-1.5 text-slate-500">
            <Users className="w-4 h-4" />
            <span>{total} enrolled</span>
          </div>
          <div className="flex items-center gap-1.5 text-green-600">
            <CheckCircle2 className="w-4 h-4" />
            <span>{completeCount} complete</span>
          </div>
          <div className="flex items-center gap-1.5 text-amber-600">
            <AlertCircle className="w-4 h-4" />
            <span>{incompleteCount} need time</span>
          </div>
        </div>
      </div>

      <Card className="mb-4">
        <CardContent className="pt-4">
          <div className="flex gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <Input placeholder="Search patients..." className="pl-9 rounded-xl bg-surface-container-low border-0 focus-visible:ring-2 focus-visible:ring-primary/20" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={programFilter} onValueChange={setProgramFilter}>
              <SelectTrigger className="w-[220px]">
                <Filter className="w-4 h-4 mr-2" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROGRAMS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="paused">Paused</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="discharged">Discharged</SelectItem>
              </SelectContent>
            </Select>
            <Select value={completionFilter} onValueChange={(v: string) => setCompletionFilter(v)}>
              <SelectTrigger className="w-[180px]">
                <Clock className="w-4 h-4 mr-2" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Completion</SelectItem>
                <SelectItem value="complete">Monthly Complete</SelectItem>
                <SelectItem value="incomplete">Needs More Time</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-1 mb-4 flex-wrap bg-surface-container-low rounded-xl p-1 w-fit">
        <button
          onClick={() => setProgramFilter("all")}
          className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${programFilter === "all" ? "bg-white text-primary shadow-sm" : "text-on-surface-variant hover:text-slate-700"}`}
        >
          All
        </button>
        {PROGRAMS.filter(p => p.value !== "all").map((p) => (
          <button
            key={p.value}
            onClick={() => setProgramFilter(programFilter === p.value ? "all" : p.value)}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${programFilter === p.value ? "bg-white text-primary shadow-sm" : "text-on-surface-variant hover:text-slate-700"}`}
          >
            {p.value}
          </button>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-slate-500">Loading worklist...</div>
          ) : worklist.length === 0 ? (
            <div className="p-8 text-center text-slate-500">No enrolled patients found matching your filters.</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-surface-container-low/50 border-0">
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Patient</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">MRN</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Program</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Status</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Risk Level</TableHead>
                    {show("riskScore") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Risk Score</TableHead>}
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Engagement</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Minutes (Month)</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Completion</TableHead>
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Last Contact</TableHead>
                    {show("callStatus") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Call Status</TableHead>}
                    {show("daysSinceLastSuccessful") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">Last Success</TableHead>}
                    {show("daysSinceLastAttempt") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">Last Attempt</TableHead>}
                    {show("totalCallAttemptsMonth") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">Calls (Mo)</TableHead>}
                    {show("unsuccessfulStreak") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">Streak</TableHead>}
                    {show("followUpDate") && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">Follow-up</TableHead>}
                    <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Enrolled</TableHead>
                    {programFilter === "TCM" && <TableHead className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">TCM Timeline</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {worklist.map((item) => {
                    const eng = item.callEngagement;
                    return (
                      <TableRow
                        key={item.enrollment.id}
                        className={`hover:bg-surface-container-low transition-colors border-0 ${
                          (item.enrollment.minutesThisMonth || 0) >= MONTHLY_THRESHOLD
                            ? "bg-green-50/30"
                            : ""
                        }`}
                      >
                        <TableCell>
                          <Link href={`/clinical/patients/${item.patient.id}`}>
                            <span className="text-blue-600 hover:underline cursor-pointer font-bold font-headline">
                              {item.patient.lastName}, {item.patient.firstName}
                            </span>
                          </Link>
                          {item.patient.phone && <div className="text-xs text-slate-400">{item.patient.phone}</div>}
                          {item.patient.careManagerName && (
                            <div className="text-[10px] text-slate-400">CM: {item.patient.careManagerName}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-slate-600 font-mono text-sm">{item.patient.mrn || "—"}</TableCell>
                        <TableCell><span className="rounded-full px-4 py-1.5 text-xs font-bold bg-indigo-100 text-indigo-700">{item.enrollment.programType}</span></TableCell>
                        <TableCell>{getStatusBadge(item.enrollment.status)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            {getRiskBadge(item.patient.riskLevel)}
                          </div>
                        </TableCell>
                        {show("riskScore") && (
                          <TableCell>
                            {item.patient.riskScore != null ? (
                              <span className="text-xs font-mono text-slate-600">{item.patient.riskScore}/10</span>
                            ) : <span className="text-xs text-slate-300">—</span>}
                          </TableCell>
                        )}
                        <TableCell>
                          {item.patient.engagementScore != null ? (
                            <div className="flex items-center gap-1">
                              <div className={`w-2 h-2 rounded-full ${
                                item.patient.engagementScore >= 7 ? "bg-green-500" :
                                item.patient.engagementScore >= 4 ? "bg-amber-400" : "bg-red-400"
                              }`} />
                              <span className="text-xs font-mono">{item.patient.engagementScore}/10</span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-300">—</span>
                          )}
                        </TableCell>
                        <TableCell>{getMinuteBadge(item.enrollment.minutesThisMonth)}</TableCell>
                        <TableCell>{getCompletionBadge(item.enrollment.minutesThisMonth)}</TableCell>
                        <TableCell className="text-sm text-slate-500">
                          {item.enrollment.lastContactDate ? new Date(item.enrollment.lastContactDate).toLocaleDateString() : "—"}
                        </TableCell>
                        {show("callStatus") && (
                          <TableCell>
                            <CallStatusCell
                              outcome={eng?.lastCallOutcome ?? null}
                              streak={eng?.unsuccessfulStreak ?? 0}
                            />
                          </TableCell>
                        )}
                        {show("daysSinceLastSuccessful") && (
                          <TableCell>
                            <DaysBadge days={eng?.daysSinceLastSuccessful ?? null} thresholds={[14, 30]} />
                          </TableCell>
                        )}
                        {show("daysSinceLastAttempt") && (
                          <TableCell>
                            <DaysBadge days={eng?.daysSinceLastAttempt ?? null} thresholds={[7, 14]} />
                          </TableCell>
                        )}
                        {show("totalCallAttemptsMonth") && (
                          <TableCell>
                            {eng && eng.totalCallAttemptsMonth > 0 ? (
                              <span className="text-xs font-mono text-slate-700">{eng.totalCallAttemptsMonth}</span>
                            ) : <span className="text-xs text-slate-300">0</span>}
                          </TableCell>
                        )}
                        {show("unsuccessfulStreak") && (
                          <TableCell>
                            {eng && eng.unsuccessfulStreak > 0 ? (
                              <span className={`text-xs font-mono font-medium ${
                                eng.unsuccessfulStreak >= 3 ? "text-red-600" :
                                eng.unsuccessfulStreak >= 2 ? "text-amber-600" : "text-slate-600"
                              }`}>{eng.unsuccessfulStreak}</span>
                            ) : <span className="text-xs text-green-600">—</span>}
                          </TableCell>
                        )}
                        {show("followUpDate") && (
                          <TableCell>
                            {item.nextFollowUpDate ? (
                              <div className="flex items-center gap-1 text-blue-600">
                                <Calendar className="w-3 h-3" />
                                <span className="text-xs">{new Date(item.nextFollowUpDate).toLocaleDateString()}</span>
                              </div>
                            ) : <span className="text-xs text-slate-300">—</span>}
                          </TableCell>
                        )}
                        <TableCell className="text-sm text-slate-500">
                          {new Date(item.enrollment.enrolledAt).toLocaleDateString()}
                        </TableCell>
                        {programFilter === "TCM" && (
                          <TableCell>
                            <TcmCountdownCell
                              enrolledAt={item.enrollment.enrolledAt}
                              lastContactDate={item.enrollment.lastContactDate}
                            />
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <span className="text-sm text-slate-500">Page {page} of {totalPages} ({total} total)</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
              <ChevronLeft className="w-4 h-4 mr-1" /> Previous
            </Button>
            <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
              Next <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
