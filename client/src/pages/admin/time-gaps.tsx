import { useState, useMemo, Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch, isAdmin } from "@/lib/admin-auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Clock, Timer, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight,
  Search, ArrowUpDown, TrendingUp, Users, Zap, ChevronDown, ChevronRight as ChevronRightIcon,
  DollarSign, TrendingDown,
} from "lucide-react";

interface TimeGapRow {
  patientId: number;
  patientName: string;
  programType: string;
  practiceId: number;
  practiceName: string;
  careManagerName: string | null;
  minutesLogged: number;
  entryCount: number;
  lastLogDate: string;
  nextTierMinutes: number | null;
  minutesToNextTier: number | null;
  nextTierCode: string | null;
  currentTierCode: string | null;
  isComplete: boolean;
  currentBilledValueCents: number;
  nextTierValueCents: number | null;
  currentLynkRevenueCents: number;
  nextTierLynkRevenueCents: number | null;
}

function formatDollars(cents: number) {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface TimeGapsResponse {
  success: boolean;
  data: TimeGapRow[];
  month: string;
}

interface TimeGapsPageProps {
  practices: { id: number; name: string }[];
  onNavigateToPatient?: (patientId: number) => void;
  effectiveRole?: string;
}

const PROGRAM_COLORS: Record<string, string> = {
  CCM: "bg-blue-100 text-blue-800",
  RPM: "bg-purple-100 text-purple-800",
  BHI: "bg-amber-100 text-amber-800",
  PCM: "bg-green-100 text-green-800",
  RTM: "bg-pink-100 text-pink-800",
  APCM: "bg-cyan-100 text-cyan-800",
};

const PROGRAM_LIST = ["CCM", "RPM", "BHI", "PCM", "RTM", "APCM"];
const MONTHS = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];

function getMonthLabel(monthStr: string) {
  const [y, m] = monthStr.split("-");
  return `${MONTHS[parseInt(m) - 1]} ${y}`;
}

function getCurrentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function prevMonth(m: string) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function nextMonth(m: string) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function daysLeftInMonth(monthStr: string) {
  const now = new Date();
  const [y, mo] = monthStr.split("-").map(Number);
  const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === mo;
  if (!isCurrentMonth) return null;
  const lastDay = new Date(y, mo, 0).getDate();
  return lastDay - now.getDate();
}

type UrgencyLevel = "critical" | "warning" | "caution" | "comfortable" | "complete" | "no-tier";

function getUrgency(row: TimeGapRow): UrgencyLevel {
  if (row.isComplete) return "complete";
  if (row.minutesToNextTier === null) return "no-tier";
  if (row.minutesToNextTier <= 5) return "critical";
  if (row.minutesToNextTier <= 15) return "warning";
  if (row.minutesToNextTier <= 30) return "caution";
  return "comfortable";
}

const URGENCY_CONFIG: Record<UrgencyLevel, { label: string; barClass: string; badgeClass: string; rowClass: string }> = {
  critical:    { label: "≤5 min away",  barClass: "bg-red-500",    badgeClass: "bg-red-100 text-red-800 border-red-200",    rowClass: "border-l-4 border-l-red-400 bg-red-50/30" },
  warning:     { label: "≤15 min away", barClass: "bg-orange-400",  badgeClass: "bg-orange-100 text-orange-800 border-orange-200", rowClass: "border-l-4 border-l-orange-400 bg-orange-50/20" },
  caution:     { label: "≤30 min away", barClass: "bg-amber-400",   badgeClass: "bg-amber-100 text-amber-800 border-amber-200",   rowClass: "border-l-4 border-l-amber-400 bg-amber-50/20" },
  comfortable: { label: ">30 min away", barClass: "bg-slate-300",   badgeClass: "bg-slate-100 text-slate-700 border-slate-200",   rowClass: "" },
  complete:    { label: "Fully billed",  barClass: "bg-emerald-500", badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200", rowClass: "" },
  "no-tier":   { label: "No tier data", barClass: "bg-slate-200",   badgeClass: "bg-slate-100 text-slate-500 border-slate-200",   rowClass: "" },
};

type SortKey = "gap" | "minutes" | "patient" | "program" | "practice";
type SortDir = "asc" | "desc";

function ExpandedEntriesRow({
  patientId,
  month,
  programType,
  colSpan,
}: {
  patientId: number;
  month: string;
  programType: string;
  colSpan: number;
}) {
  const { data, isLoading } = useQuery<{ success: boolean; entries: any[] }>({
    queryKey: ["/api/admin/time-gaps/entries", patientId, month, programType],
    queryFn: async () => {
      const res = await adminFetch(
        `/api/admin/time-gaps/entries?patientId=${patientId}&month=${month}&programType=${programType}`
      );
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  return (
    <tr>
      <td colSpan={colSpan} className="px-0 pb-1 pt-0">
        <div className="mx-4 mb-2 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
          {isLoading ? (
            <div className="py-4 text-center text-xs text-slate-400">Loading entries…</div>
          ) : !data?.entries?.length ? (
            <div className="py-4 text-center text-xs text-slate-400">No entries found</div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200">
                  <th className="text-left px-3 py-2 font-medium text-slate-500">Date</th>
                  <th className="text-left px-3 py-2 font-medium text-slate-500">Staff</th>
                  <th className="text-left px-3 py-2 font-medium text-slate-500">Role</th>
                  <th className="text-right px-3 py-2 font-medium text-slate-500">Minutes</th>
                  <th className="text-left px-3 py-2 font-medium text-slate-500">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.entries.map((e: any, i: number) => (
                  <tr key={i} className="hover:bg-white transition-colors">
                    <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                      {e.logDate ? new Date(e.logDate).toLocaleDateString() : "—"}
                    </td>
                    <td className="px-3 py-2 text-slate-700 font-medium">{e.staffName || "—"}</td>
                    <td className="px-3 py-2 text-slate-500">{e.staffRole || "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-800 tabular-nums">{e.minutes}</td>
                    <td className="px-3 py-2 text-slate-400 italic max-w-xs truncate">{e.description || ""}</td>
                  </tr>
                ))}
                <tr className="bg-slate-100 border-t border-slate-200">
                  <td colSpan={3} className="px-3 py-1.5 text-xs font-medium text-slate-500">Total</td>
                  <td className="px-3 py-1.5 text-right text-xs font-bold text-slate-800 tabular-nums">
                    {data.entries.reduce((s: number, e: any) => s + Number(e.minutes), 0)}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function TimeGapsPage({ practices, onNavigateToPatient, effectiveRole }: TimeGapsPageProps) {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth());
  const [practiceFilter, setPracticeFilter] = useState<string>("all");
  const [programFilter, setProgramFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState<string>("all");
  const [careManagerFilter, setCareManagerFilter] = useState<string>("all");
  const [showComplete, setShowComplete] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("gap");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const showBilling = effectiveRole
    ? effectiveRole === "admin" || effectiveRole === "super_admin"
    : isAdmin();

  function toggleExpand(key: string) {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const daysLeft = daysLeftInMonth(selectedMonth);

  const queryParams = new URLSearchParams({ month: selectedMonth });
  if (practiceFilter !== "all") queryParams.set("practiceId", practiceFilter);
  if (programFilter !== "all") queryParams.set("programType", programFilter);

  const { data, isLoading, isFetching } = useQuery<TimeGapsResponse>({
    queryKey: ["/api/admin/time-gaps", selectedMonth, practiceFilter, programFilter],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/time-gaps?${queryParams}`);
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const rows = data?.data ?? [];

  const careManagers = useMemo(() => {
    const names = new Set<string>();
    for (const r of rows) {
      if (r.careManagerName) names.add(r.careManagerName);
    }
    return Array.from(names).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    let out = [...rows];

    if (!showComplete) out = out.filter((r) => !r.isComplete);

    if (search.trim()) {
      const s = search.toLowerCase();
      out = out.filter(
        (r) =>
          r.patientName.toLowerCase().includes(s) ||
          r.practiceName.toLowerCase().includes(s) ||
          (r.careManagerName || "").toLowerCase().includes(s)
      );
    }

    if (urgencyFilter !== "all") {
      out = out.filter((r) => getUrgency(r) === urgencyFilter);
    }

    if (careManagerFilter !== "all") {
      out = out.filter((r) => (r.careManagerName || "") === careManagerFilter);
    }

    out.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "gap") {
        const ga = a.minutesToNextTier ?? 9999;
        const gb = b.minutesToNextTier ?? 9999;
        cmp = ga - gb;
      } else if (sortKey === "minutes") {
        cmp = b.minutesLogged - a.minutesLogged;
      } else if (sortKey === "patient") {
        cmp = a.patientName.localeCompare(b.patientName);
      } else if (sortKey === "program") {
        cmp = a.programType.localeCompare(b.programType);
      } else if (sortKey === "practice") {
        cmp = a.practiceName.localeCompare(b.practiceName);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return out;
  }, [rows, showComplete, search, urgencyFilter, careManagerFilter, sortKey, sortDir]);

  // Stat cards reflect all active filters (practice/program/search/urgency/careManager)
  // but ignore showComplete so "Fully Billed" always counts complete rows in scope
  const statsBase = useMemo(() => {
    let out = [...rows];
    if (search.trim()) {
      const s = search.toLowerCase();
      out = out.filter(
        (r) =>
          r.patientName.toLowerCase().includes(s) ||
          r.practiceName.toLowerCase().includes(s) ||
          (r.careManagerName || "").toLowerCase().includes(s)
      );
    }
    if (urgencyFilter !== "all") {
      out = out.filter((r) => getUrgency(r) === urgencyFilter);
    }
    if (careManagerFilter !== "all") {
      out = out.filter((r) => (r.careManagerName || "") === careManagerFilter);
    }
    return out;
  }, [rows, search, urgencyFilter, careManagerFilter]);

  const stats = useMemo(() => {
    const active = statsBase.filter((r) => !r.isComplete && r.minutesToNextTier !== null);
    const totalBilledCents = statsBase.reduce((s, r) => s + (r.currentBilledValueCents || 0), 0);
    const atRiskCents = active
      .filter((r) => (r.minutesToNextTier ?? 999) <= 15 && r.nextTierValueCents)
      .reduce((s, r) => s + (r.nextTierValueCents || 0), 0);
    const totalLynkRevenueCents = statsBase.reduce((s, r) => s + (r.currentLynkRevenueCents || 0), 0);
    const atRiskLynkCents = active
      .filter((r) => (r.minutesToNextTier ?? 999) <= 15 && r.nextTierLynkRevenueCents)
      .reduce((s, r) => s + (r.nextTierLynkRevenueCents || 0), 0);
    return {
      total: statsBase.length,
      critical: active.filter((r) => (r.minutesToNextTier ?? 999) <= 5).length,
      warning: active.filter((r) => { const g = r.minutesToNextTier ?? 999; return g > 5 && g <= 15; }).length,
      complete: statsBase.filter((r) => r.isComplete).length,
      uniquePatients: new Set(statsBase.map((r) => r.patientId)).size,
      totalBilledCents,
      atRiskCents,
      totalLynkRevenueCents,
      atRiskLynkCents,
    };
  }, [statsBase]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
  }

  function SortBtn({ label, k }: { label: string; k: SortKey }) {
    return (
      <button
        className={`flex items-center gap-1 text-xs font-medium hover:text-slate-900 transition-colors ${sortKey === k ? "text-slate-900" : "text-slate-500"}`}
        onClick={() => toggleSort(k)}
      >
        {label}
        <ArrowUpDown className={`h-3 w-3 ${sortKey === k ? "opacity-100" : "opacity-40"}`} />
      </button>
    );
  }

  const isCurrentMonth = selectedMonth === getCurrentMonth();

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Timer className="h-5 w-5 text-blue-600" />
            Time Gap Worklist
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Patients with logged time and remaining minutes to reach the next billing tier
          </p>
        </div>
        {/* Month Nav */}
        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shadow-sm">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSelectedMonth(prevMonth(selectedMonth))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-semibold text-slate-800 min-w-[90px] text-center">
            {getMonthLabel(selectedMonth)}
          </span>
          <Button
            variant="ghost" size="icon" className="h-7 w-7"
            onClick={() => setSelectedMonth(nextMonth(selectedMonth))}
            disabled={isCurrentMonth}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className={`grid grid-cols-2 gap-3 ${showBilling ? "md:grid-cols-7" : "md:grid-cols-5"}`}>
        <Card className="bg-white border-slate-200 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-slate-400" />
              <span className="text-xs text-slate-500">Patients w/ Time</span>
            </div>
            <p className="text-2xl font-bold text-slate-800 mt-1">{stats.uniquePatients}</p>
            <p className="text-xs text-slate-400">{stats.total} program entries</p>
          </CardContent>
        </Card>
        <Card className="bg-red-50 border-red-200 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-red-500" />
              <span className="text-xs text-red-600">Within 5 min</span>
            </div>
            <p className="text-2xl font-bold text-red-700 mt-1">{stats.critical}</p>
            <p className="text-xs text-red-400">Ready to bill now</p>
          </CardContent>
        </Card>
        <Card className="bg-orange-50 border-orange-200 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-orange-500" />
              <span className="text-xs text-orange-600">Within 15 min</span>
            </div>
            <p className="text-2xl font-bold text-orange-700 mt-1">{stats.warning}</p>
            <p className="text-xs text-orange-400">Quick reach</p>
          </CardContent>
        </Card>
        <Card className="bg-emerald-50 border-emerald-200 shadow-sm">
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span className="text-xs text-emerald-600">Fully Billed</span>
            </div>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{stats.complete}</p>
            <p className="text-xs text-emerald-400">Max tier reached</p>
          </CardContent>
        </Card>
        <Card className={`shadow-sm ${daysLeft !== null && daysLeft <= 5 ? "bg-red-50 border-red-200" : "bg-blue-50 border-blue-200"}`}>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <Clock className={`h-4 w-4 ${daysLeft !== null && daysLeft <= 5 ? "text-red-500" : "text-blue-500"}`} />
              <span className={`text-xs ${daysLeft !== null && daysLeft <= 5 ? "text-red-600" : "text-blue-600"}`}>
                {isCurrentMonth ? "Days Left" : "Month"}
              </span>
            </div>
            <p className={`text-2xl font-bold mt-1 ${daysLeft !== null && daysLeft <= 5 ? "text-red-700" : "text-blue-700"}`}>
              {daysLeft !== null ? daysLeft : "—"}
            </p>
            <p className={`text-xs ${daysLeft !== null && daysLeft <= 5 ? "text-red-400" : "text-blue-400"}`}>
              {isCurrentMonth ? "days remaining" : "past month"}
            </p>
          </CardContent>
        </Card>
        {showBilling && (
          <>
            <Card className="bg-violet-50 border-violet-200 shadow-sm">
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-violet-500" />
                  <span className="text-xs text-violet-600">Current Tier Value</span>
                </div>
                <p className="text-lg font-bold text-violet-700 mt-1 tabular-nums">
                  {formatDollars(stats.totalBilledCents)}
                </p>
                <p className="text-xs text-violet-500 font-semibold tabular-nums">
                  Lynk: {formatDollars(stats.totalLynkRevenueCents)}
                </p>
                <p className="text-xs text-violet-400">Medicare · Lynk revenue</p>
              </CardContent>
            </Card>
            <Card className="bg-rose-50 border-rose-200 shadow-sm">
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <TrendingDown className="h-4 w-4 text-rose-500" />
                  <span className="text-xs text-rose-600">At-Risk (≤15 min)</span>
                </div>
                <p className="text-lg font-bold text-rose-700 mt-1 tabular-nums">
                  {formatDollars(stats.atRiskCents)}
                </p>
                <p className="text-xs text-rose-500 font-semibold tabular-nums">
                  Lynk: {formatDollars(stats.atRiskLynkCents)}
                </p>
                <p className="text-xs text-rose-400">Medicare · Lynk at risk</p>
              </CardContent>
            </Card>
          </>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="Search patients, practices..."
            className="pl-8 h-8 text-sm"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={practiceFilter} onValueChange={setPracticeFilter}>
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="All Practices" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Practices</SelectItem>
            {practices.map((p) => (
              <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={programFilter} onValueChange={setProgramFilter}>
          <SelectTrigger className="h-8 w-32 text-xs">
            <SelectValue placeholder="All Programs" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Programs</SelectItem>
            {PROGRAM_LIST.map((p) => (
              <SelectItem key={p} value={p}>{p}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
          <SelectTrigger className="h-8 w-40 text-xs">
            <SelectValue placeholder="All Urgencies" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Urgencies</SelectItem>
            <SelectItem value="critical">≤5 min (Critical)</SelectItem>
            <SelectItem value="warning">≤15 min (Warning)</SelectItem>
            <SelectItem value="caution">≤30 min (Caution)</SelectItem>
            <SelectItem value="comfortable">30+ min</SelectItem>
          </SelectContent>
        </Select>
        <Select value={careManagerFilter} onValueChange={setCareManagerFilter}>
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="All Care Managers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Care Managers</SelectItem>
            {careManagers.map((name) => (
              <SelectItem key={name} value={name}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant={showComplete ? "default" : "outline"}
          size="sm"
          className="h-8 text-xs gap-1"
          onClick={() => setShowComplete((v) => !v)}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {showComplete ? "Hide" : "Show"} Complete
        </Button>
      </div>

      {/* Results count */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">
          {isFetching && !isLoading ? "Refreshing…" : `${filtered.length} patient-program entries`}
        </p>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          {Object.entries(URGENCY_CONFIG)
            .filter(([k]) => ["critical", "warning", "caution", "comfortable"].includes(k))
            .map(([k, v]) => (
              <span key={k} className="flex items-center gap-1">
                <span className={`inline-block w-2 h-2 rounded-full ${v.barClass}`} />
                {v.label}
              </span>
            ))}
        </div>
      </div>

      {/* Table */}
      <Card className="shadow-sm border-slate-200">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-16 text-slate-400">
              <Clock className="h-6 w-6 animate-spin mr-2" />
              Loading time data…
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <TrendingUp className="h-8 w-8 mb-2 opacity-30" />
              <p className="text-sm">No patients match the current filters</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50">
                    <th className="text-left px-4 py-2.5">
                      <SortBtn label="Patient" k="patient" />
                    </th>
                    <th className="text-left px-3 py-2.5 hidden md:table-cell">
                      <SortBtn label="Practice" k="practice" />
                    </th>
                    <th className="text-left px-3 py-2.5">
                      <SortBtn label="Program" k="program" />
                    </th>
                    <th className="text-left px-3 py-2.5">
                      <SortBtn label="Min Logged" k="minutes" />
                    </th>
                    <th className="text-left px-3 py-2.5">Current Tier</th>
                    <th className="text-left px-3 py-2.5">
                      <SortBtn label="Gap to Next" k="gap" />
                    </th>
                    <th className="text-left px-3 py-2.5 hidden lg:table-cell">Care Manager</th>
                    {showBilling && (
                      <th className="text-right px-3 py-2.5 hidden xl:table-cell">
                        <div className="text-xs font-medium text-violet-600">Medicare / Lynk</div>
                        <div className="text-[10px] text-slate-400 font-normal">current · +next tier</div>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row, idx) => {
                    const urgency = getUrgency(row);
                    const cfg = URGENCY_CONFIG[urgency];
                    const pct = row.nextTierMinutes
                      ? Math.min(100, Math.round((row.minutesLogged / row.nextTierMinutes) * 100))
                      : row.isComplete ? 100 : 0;
                    const rowKey = `${row.patientId}-${row.programType}-${idx}`;
                    const isExpanded = expandedRows.has(rowKey);

                    return (
                      <Fragment key={rowKey}>
                      <tr className={`hover:bg-slate-50 transition-colors ${cfg.rowClass}`}>
                        {/* Patient */}
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-1.5">
                            <button
                              className="mt-0.5 shrink-0 text-slate-400 hover:text-slate-600 transition-colors"
                              onClick={() => toggleExpand(rowKey)}
                              aria-label={isExpanded ? "Collapse" : "Expand"}
                            >
                              {isExpanded
                                ? <ChevronDown className="h-3.5 w-3.5" />
                                : <ChevronRightIcon className="h-3.5 w-3.5" />}
                            </button>
                            <span>
                              <button
                                className="font-medium text-slate-900 text-sm hover:text-blue-700 transition-colors text-left"
                                onClick={() => onNavigateToPatient && onNavigateToPatient(row.patientId)}
                              >
                                {row.patientName}
                              </button>
                              <div className="text-xs text-slate-400 mt-0.5">
                                Last: {row.lastLogDate || "—"} · {row.entryCount} {row.entryCount === 1 ? "entry" : "entries"}
                              </div>
                            </span>
                          </div>
                        </td>

                        {/* Practice */}
                        <td className="px-3 py-3 hidden md:table-cell">
                          <span className="text-xs text-slate-600 leading-tight">{row.practiceName}</span>
                        </td>

                        {/* Program */}
                        <td className="px-3 py-3">
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PROGRAM_COLORS[row.programType] || "bg-slate-100 text-slate-700"}`}>
                            {row.programType}
                          </span>
                        </td>

                        {/* Minutes logged + bar */}
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-800 tabular-nums w-8 text-right">
                              {row.minutesLogged}
                            </span>
                            <div className="flex-1 min-w-[60px] max-w-[80px] bg-slate-100 rounded-full h-1.5 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${cfg.barClass}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                          {row.nextTierMinutes && (
                            <div className="text-xs text-slate-400 mt-0.5 pl-10">
                              of {row.nextTierMinutes} min
                            </div>
                          )}
                        </td>

                        {/* Current Tier */}
                        <td className="px-3 py-3">
                          {row.currentTierCode ? (
                            <span className="text-xs font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                              {row.currentTierCode}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Below min</span>
                          )}
                        </td>

                        {/* Gap */}
                        <td className="px-3 py-3">
                          {row.isComplete ? (
                            <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${URGENCY_CONFIG.complete.badgeClass}`}>
                              <CheckCircle2 className="inline h-3 w-3 mr-0.5 -mt-0.5" />
                              Fully billed
                            </span>
                          ) : row.minutesToNextTier !== null ? (
                            <div>
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${cfg.badgeClass}`}>
                                {row.minutesToNextTier} min to {row.nextTierCode}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        {/* Care Manager */}
                        <td className="px-3 py-3 hidden lg:table-cell">
                          <span className="text-xs text-slate-500">
                            {row.careManagerName || <span className="text-slate-300 italic">Unassigned</span>}
                          </span>
                        </td>

                        {/* Billing Value (admin only) */}
                        {showBilling && (
                          <td className="px-3 py-3 hidden xl:table-cell text-right">
                            {/* Medicare claim value */}
                            <div className="text-xs font-semibold text-violet-700 tabular-nums">
                              {row.currentBilledValueCents > 0 ? formatDollars(row.currentBilledValueCents) : "—"}
                            </div>
                            {/* Lynk revenue */}
                            {row.currentLynkRevenueCents > 0 && (
                              <div className="text-xs text-emerald-600 font-medium tabular-nums">
                                Lynk: {formatDollars(row.currentLynkRevenueCents)}
                              </div>
                            )}
                            {/* Next tier values */}
                            {!row.isComplete && (row.nextTierValueCents || row.nextTierLynkRevenueCents) ? (
                              <div className="text-xs text-rose-400 tabular-nums mt-0.5 border-t border-slate-100 pt-0.5">
                                {row.nextTierValueCents ? `+${formatDollars(row.nextTierValueCents)}` : ""}
                                {row.nextTierLynkRevenueCents ? (
                                  <span className="text-rose-500 ml-1">/ +{formatDollars(row.nextTierLynkRevenueCents)}</span>
                                ) : null}
                              </div>
                            ) : row.isComplete ? (
                              <div className="text-xs text-emerald-500 mt-0.5">✓ Max tier</div>
                            ) : null}
                          </td>
                        )}

                      </tr>
                      {isExpanded && (
                        <ExpandedEntriesRow
                          patientId={row.patientId}
                          month={selectedMonth}
                          programType={row.programType}
                          colSpan={showBilling ? 8 : 7}
                        />
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
