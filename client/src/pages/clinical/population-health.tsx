import { useQuery } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { adminFetch } from "@/lib/admin-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Link } from "wouter";
import {
  Users, AlertTriangle, Heart, TrendingUp, FileCheck, ClipboardCheck,
  Globe, UserCheck, Activity, FlaskConical, Pill,
  ChevronUp, ChevronDown, Minus, RotateCcw
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
  PieChart, Pie, Cell
} from "recharts";

interface TrendPoint {
  label: string;
  newEnrollments?: number;
  totalMinutes?: number;
  patientCount?: number;
}

interface PopulationHealthData {
  totalActivePatients: number;
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  avgRiskScore: number | null;
  avgEngagementScore: number | null;
  sdohScreeningRate: number;
  consentRate: number;
  topRiskPatients: {
    id: number;
    firstName: string;
    lastName: string;
    mrn: string;
    riskScore: number | null;
    riskLevel: string;
    engagementScore: number | null;
    careManagerId: number | null;
    careManagerName: string | null;
    location: string | null;
    programTypes: string[];
  }[];
  enrollmentTrend?: TrendPoint[];
  careTrend?: TrendPoint[];
}

interface ClinicalOutcomeData {
  bpControlRate: number | null;
  bpControlled: number;
  bpTotal: number;
  a1cControlRate: number | null;
  a1cUnder8: number;
  a1cTotal: number;
  avgMedCount: number;
  polypharmacyCount: number;
  improving: number;
  stable: number;
  worsening: number;
  totalWithTrend: number;
  availableLocations: string[];
  availablePractices?: { id: number; name: string }[];
}

interface AdminUser {
  id: number;
  name: string;
  role: string;
}

function StatCard({ icon: Icon, label, value, sub, color, iconColor }: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
  iconColor?: string;
}) {
  return (
    <Card className="ambient-shadow ghost-border">
      <CardContent className="p-5 flex gap-4 items-start">
        <div className={`mt-0.5 p-2.5 rounded-lg ${color || "bg-blue-50"}`}>
          <Icon className={`w-5 h-5 ${iconColor || "text-blue-600"}`} />
        </div>
        <div>
          <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">{label}</p>
          <p className="text-4xl font-extrabold font-headline text-slate-900 mt-0.5">{value}</p>
          {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function riskBadge(level: string) {
  if (level === "high") return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-red-100 text-red-700">High</span>;
  if (level === "medium") return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-amber-100 text-amber-700">Medium</span>;
  return <span className="rounded-full px-4 py-1.5 text-xs font-bold bg-green-100 text-green-700">Low</span>;
}

function pct(n: number) {
  return `${Math.round(n)}%`;
}

function fmtMins(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

const trendChartColors = ["#22c55e", "#94a3b8", "#ef4444"];

export default function PopulationHealth({
  apiPath = "/api/clinical/population-health",
  patientLinkBase = "/clinical",
  onOpenPatient,
}: {
  apiPath?: string;
  patientLinkBase?: string;
  onOpenPatient?: (id: number) => void;
} = {}) {
  const [filterProgram, setFilterProgram] = useState<string>("all");
  const [filterCareManager, setFilterCareManager] = useState<string>("all");
  const [filterLocation, setFilterLocation] = useState<string>("all");
  const [filterDateFrom, setFilterDateFrom] = useState<string>("");
  const [filterDateTo, setFilterDateTo] = useState<string>("");
  // True once we learn from the API that we're in all-practice (admin) context
  const [usePracticeFilter, setUsePracticeFilter] = useState(false);

  const hasFilters = filterProgram !== "all" || filterCareManager !== "all" || filterLocation !== "all" || filterDateFrom || filterDateTo;

  function clearFilters() {
    setFilterProgram("all");
    setFilterCareManager("all");
    setFilterLocation("all");
    setFilterDateFrom("");
    setFilterDateTo("");
  }

  const { data, isLoading, error } = useQuery<PopulationHealthData>({
    queryKey: [apiPath],
    queryFn: async () => {
      const res = await adminFetch(apiPath);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  // Build clinical outcomes query params
  const clinicalParams = new URLSearchParams();
  if (filterProgram !== "all") clinicalParams.set("programType", filterProgram);
  if (filterCareManager !== "all") clinicalParams.set("careManagerId", filterCareManager);
  if (filterLocation !== "all") {
    if (usePracticeFilter) {
      clinicalParams.set("practiceIdFilter", filterLocation);
    } else {
      clinicalParams.set("location", filterLocation);
    }
  }
  if (filterDateFrom) clinicalParams.set("dateFrom", filterDateFrom);
  if (filterDateTo) clinicalParams.set("dateTo", filterDateTo);
  const clinicalApiUrl = `/api/clinical/population-health-clinical${clinicalParams.toString() ? "?" + clinicalParams.toString() : ""}`;

  const { data: clinicalData, isLoading: clinicalLoading } = useQuery<ClinicalOutcomeData>({
    queryKey: ["/api/clinical/population-health-clinical", filterProgram, filterCareManager, filterLocation, filterDateFrom, filterDateTo, usePracticeFilter],
    queryFn: async () => {
      const res = await adminFetch(clinicalApiUrl);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  // Once we receive availablePractices from the API, switch to practice-filter mode
  useEffect(() => {
    if ((clinicalData?.availablePractices?.length ?? 0) > 0) {
      setUsePracticeFilter(true);
    }
  }, [clinicalData]);

  // Load care managers for filter dropdown (/api/clinical/users returns a raw array)
  const { data: allUsers = [] } = useQuery<AdminUser[]>({
    queryKey: ["/api/clinical/users"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/users");
      if (!res.ok) return [];
      return res.json();
    },
  });
  const careManagers = allUsers.filter(u => u.role === "care_coordinator");

  if (isLoading) return (
    <div className="p-8 text-slate-500 text-sm animate-pulse">Loading population health data...</div>
  );

  if (error || !data) return (
    <div className="p-8 text-red-500 text-sm">Failed to load population health data.</div>
  );

  const highPct = data.totalActivePatients > 0 ? (data.highRiskCount / data.totalActivePatients) * 100 : 0;
  const medPct = data.totalActivePatients > 0 ? (data.mediumRiskCount / data.totalActivePatients) * 100 : 0;
  const lowPct = data.totalActivePatients > 0 ? (data.lowRiskCount / data.totalActivePatients) * 100 : 0;

  const hasTrends = (data.enrollmentTrend && data.enrollmentTrend.length > 0) ||
                    (data.careTrend && data.careTrend.length > 0);

  const trendPieData = clinicalData ? [
    { name: "Improving", value: clinicalData.improving },
    { name: "Stable", value: clinicalData.stable },
    { name: "Worsening", value: clinicalData.worsening },
  ].filter(d => d.value > 0) : [];

  const filteredRiskPatients = data.topRiskPatients.filter(p => {
    if (filterProgram !== "all" && !p.programTypes.includes(filterProgram)) return false;
    if (filterCareManager !== "all" && String(p.careManagerId) !== filterCareManager) return false;
    // In practice-filter mode filterLocation is a practice ID — the API already scopes the data;
    // skip the in-memory location string comparison to avoid incorrect exclusions
    if (!usePracticeFilter && filterLocation !== "all" && p.location !== filterLocation) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Globe className="w-6 h-6 text-blue-600" />
          <div>
            <h1 className="text-xl font-headline font-bold text-slate-900">Population Health Panel</h1>
            <p className="text-sm text-slate-500">Overview of risk, engagement, and clinical outcomes across all active patients</p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-end gap-3 flex-wrap">
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-slate-500 font-medium uppercase tracking-wide">Program</Label>
              <Select value={filterProgram} onValueChange={setFilterProgram}>
                <SelectTrigger className="h-8 w-32 text-xs border-slate-200">
                  <SelectValue placeholder="All" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Programs</SelectItem>
                  <SelectItem value="CCM">CCM</SelectItem>
                  <SelectItem value="RPM">RPM</SelectItem>
                  <SelectItem value="BHI">BHI</SelectItem>
                  <SelectItem value="PCM">PCM</SelectItem>
                  <SelectItem value="APCM">APCM</SelectItem>
                  <SelectItem value="RTM">RTM</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-slate-500 font-medium uppercase tracking-wide">Care Manager</Label>
              <Select value={filterCareManager} onValueChange={setFilterCareManager}>
                <SelectTrigger className="h-8 w-44 text-xs border-slate-200">
                  <SelectValue placeholder="All CMs" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Care Managers</SelectItem>
                  {careManagers.map(cm => (
                    <SelectItem key={cm.id} value={String(cm.id)}>{cm.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-slate-500 font-medium uppercase tracking-wide">Clinic / Location</Label>
              <Select value={filterLocation} onValueChange={setFilterLocation}>
                <SelectTrigger className="h-8 w-44 text-xs border-slate-200">
                  <SelectValue placeholder="All Clinics" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Clinics</SelectItem>
                  {usePracticeFilter
                    ? (clinicalData?.availablePractices ?? []).map(p => (
                        <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                      ))
                    : (clinicalData?.availableLocations ?? []).map(loc => (
                        <SelectItem key={loc} value={loc}>{loc}</SelectItem>
                      ))
                  }
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-slate-500 font-medium uppercase tracking-wide">Date From</Label>
              <Input
                type="date"
                value={filterDateFrom}
                onChange={e => setFilterDateFrom(e.target.value)}
                className="h-8 w-36 text-xs border-slate-200"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-slate-500 font-medium uppercase tracking-wide">Date To</Label>
              <Input
                type="date"
                value={filterDateTo}
                onChange={e => setFilterDateTo(e.target.value)}
                className="h-8 w-36 text-xs border-slate-200"
              />
            </div>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-8 text-xs gap-1 text-slate-500">
                <RotateCcw className="w-3.5 h-3.5" />
                Clear filters
              </Button>
            )}

            {hasFilters && (
              <span className="text-xs text-blue-600 font-medium ml-auto self-center">
                Filters active — clinical outcomes reflect filtered population
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Enrollment/Risk Summary Stats */}
      <div>
        <p className="text-xs font-bold font-headline text-on-surface-variant uppercase tracking-widest mb-3">Enrollment & Risk</p>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <StatCard icon={Users} label="Active Patients" value={data.totalActivePatients} color="bg-blue-50" iconColor="text-blue-600" />
          <StatCard icon={AlertTriangle} label="High Risk" value={data.highRiskCount}
            sub={`${pct(highPct)} of panel`} color="bg-red-50" iconColor="text-red-500" />
          <StatCard icon={Heart} label="Avg Risk Score"
            value={data.avgRiskScore != null ? `${data.avgRiskScore.toFixed(1)}/10` : "—"}
            color="bg-orange-50" iconColor="text-orange-500" />
          <StatCard icon={TrendingUp} label="Avg Engagement"
            value={data.avgEngagementScore != null ? `${data.avgEngagementScore.toFixed(1)}/10` : "—"}
            color="bg-teal-50" iconColor="text-teal-600" />
          <StatCard icon={ClipboardCheck} label="SDOH Screened" value={pct(data.sdohScreeningRate)} color="bg-purple-50" iconColor="text-purple-600" />
          <StatCard icon={FileCheck} label="Consent Rate" value={pct(data.consentRate)} color="bg-green-50" iconColor="text-green-600" />
        </div>
      </div>

      {/* Clinical Outcome Cards */}
      <div>
        <p className="text-xs font-bold font-headline text-on-surface-variant uppercase tracking-widest mb-3">
          Clinical Outcomes {hasFilters && <span className="text-blue-400 normal-case font-normal">(filtered)</span>}
        </p>
        {clinicalLoading ? (
          <div className="text-sm text-slate-400 animate-pulse py-4">Loading clinical outcome data...</div>
        ) : clinicalData ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <StatCard
              icon={Activity}
              label="BP Control Rate"
              value={clinicalData.bpControlRate != null ? `${clinicalData.bpControlRate}%` : "—"}
              sub={clinicalData.bpTotal > 0 ? `${clinicalData.bpControlled}/${clinicalData.bpTotal} hypertensive pts` : "No hypertensive pts tracked"}
              color="bg-blue-50" iconColor="text-blue-600"
            />
            <StatCard
              icon={FlaskConical}
              label="A1C < 8.0"
              value={clinicalData.a1cControlRate != null ? `${clinicalData.a1cControlRate}%` : "—"}
              sub={clinicalData.a1cTotal > 0 ? `${clinicalData.a1cUnder8}/${clinicalData.a1cTotal} diabetic pts` : "No diabetic pts tracked"}
              color="bg-indigo-50" iconColor="text-indigo-600"
            />
            <StatCard
              icon={Pill}
              label="Avg Medications"
              value={clinicalData.avgMedCount > 0 ? `${clinicalData.avgMedCount}` : "—"}
              sub="active meds per patient"
              color="bg-violet-50" iconColor="text-violet-600"
            />
            <Card className="border-amber-200 bg-amber-50 ambient-shadow ghost-border">
              <CardContent className="p-5 flex gap-4 items-start">
                <div className="mt-0.5 p-2.5 rounded-lg bg-amber-100">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-xs text-amber-700 uppercase tracking-widest font-bold">Polypharmacy Flag</p>
                  <p className="text-4xl font-extrabold font-headline text-amber-900 mt-0.5">{clinicalData.polypharmacyCount}</p>
                  <p className="text-xs text-amber-600 mt-0.5">patients on 9+ medications</p>
                </div>
              </CardContent>
            </Card>
            <Card className="ambient-shadow ghost-border">
              <CardContent className="p-5">
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold mb-2">Patient Trends</p>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <ChevronUp className="w-4 h-4 text-green-500" />
                    <span className="text-xs text-slate-600">Improving:</span>
                    <span className="text-sm font-bold text-green-600">{clinicalData.improving}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Minus className="w-4 h-4 text-slate-400" />
                    <span className="text-xs text-slate-600">Stable:</span>
                    <span className="text-sm font-bold text-slate-600">{clinicalData.stable}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <ChevronDown className="w-4 h-4 text-red-500" />
                    <span className="text-xs text-slate-600">Worsening:</span>
                    <span className="text-sm font-bold text-red-600">{clinicalData.worsening}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>

      {/* Charts row */}
      {clinicalData && clinicalData.totalWithTrend > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-headline font-bold">Patient Trend Distribution (30-day BP)</CardTitle>
            </CardHeader>
            <CardContent className="pb-4 flex items-center gap-6">
              <ResponsiveContainer width="50%" height={180}>
                <PieChart>
                  <Pie
                    data={trendPieData}
                    cx="50%"
                    cy="50%"
                    outerRadius={70}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${Math.round((percent || 0) * 100)}%`}
                    labelLine={false}
                  >
                    {trendPieData.map((entry, index) => (
                      <Cell key={entry.name} fill={trendChartColors[index % trendChartColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => [v, "Patients"]} contentStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-green-500" />
                  <span className="text-sm text-slate-600">Improving: <strong>{clinicalData.improving}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-slate-400" />
                  <span className="text-sm text-slate-600">Stable: <strong>{clinicalData.stable}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-red-400" />
                  <span className="text-sm text-slate-600">Worsening: <strong>{clinicalData.worsening}</strong></span>
                </div>
                <p className="text-xs text-slate-400">Based on 30-day BP trend</p>
              </div>
            </CardContent>
          </Card>

          {/* Risk Distribution */}
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm font-headline font-bold">Risk Distribution</CardTitle></CardHeader>
            <CardContent className="pb-5">
              <div className="flex gap-4 mb-3 text-xs text-slate-500">
                <span><span className="inline-block w-2 h-2 rounded-full bg-red-400 mr-1" />High: {data.highRiskCount} ({pct(highPct)})</span>
                <span><span className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1" />Medium: {data.mediumRiskCount} ({pct(medPct)})</span>
                <span><span className="inline-block w-2 h-2 rounded-full bg-green-400 mr-1" />Low: {data.lowRiskCount} ({pct(lowPct)})</span>
              </div>
              <div className="w-full h-4 rounded-full bg-slate-100 flex overflow-hidden">
                {highPct > 0 && <div className="bg-red-400 h-full transition-all" style={{ width: `${highPct}%` }} />}
                {medPct > 0 && <div className="bg-amber-400 h-full transition-all" style={{ width: `${medPct}%` }} />}
                {lowPct > 0 && <div className="bg-green-400 h-full transition-all" style={{ width: `${lowPct}%` }} />}
              </div>
              <div className="mt-6 space-y-2">
                <p className="text-xs text-slate-500 font-medium">Clinical Snapshot</p>
                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
                  <div className="bg-slate-50 rounded p-2">
                    <span className="font-medium text-blue-600">{clinicalData?.bpControlRate != null ? `${clinicalData.bpControlRate}%` : "—"}</span>
                    <span className="ml-1">BP controlled</span>
                  </div>
                  <div className="bg-slate-50 rounded p-2">
                    <span className="font-medium text-indigo-600">{clinicalData?.a1cControlRate != null ? `${clinicalData.a1cControlRate}%` : "—"}</span>
                    <span className="ml-1">A1C &lt; 8.0</span>
                  </div>
                  <div className="bg-slate-50 rounded p-2">
                    <span className="font-medium text-violet-600">{clinicalData?.avgMedCount ?? "—"}</span>
                    <span className="ml-1">avg meds</span>
                  </div>
                  <div className="bg-amber-50 rounded p-2 border border-amber-100">
                    <span className="font-medium text-amber-600">{clinicalData?.polypharmacyCount ?? "—"}</span>
                    <span className="ml-1 text-amber-700">polypharmacy</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm font-headline font-bold">Risk Distribution</CardTitle></CardHeader>
          <CardContent className="pb-5">
            <div className="flex gap-4 mb-3 text-xs text-slate-500">
              <span><span className="inline-block w-2 h-2 rounded-full bg-red-400 mr-1" />High: {data.highRiskCount} ({pct(highPct)})</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1" />Medium: {data.mediumRiskCount} ({pct(medPct)})</span>
              <span><span className="inline-block w-2 h-2 rounded-full bg-green-400 mr-1" />Low: {data.lowRiskCount} ({pct(lowPct)})</span>
            </div>
            <div className="w-full h-4 rounded-full bg-slate-100 flex overflow-hidden">
              {highPct > 0 && <div className="bg-red-400 h-full transition-all" style={{ width: `${highPct}%` }} />}
              {medPct > 0 && <div className="bg-amber-400 h-full transition-all" style={{ width: `${medPct}%` }} />}
              {lowPct > 0 && <div className="bg-green-400 h-full transition-all" style={{ width: `${lowPct}%` }} />}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Trend Charts */}
      {hasTrends && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.enrollmentTrend && data.enrollmentTrend.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-headline font-bold">New Enrollments — Last 6 Months</CardTitle>
              </CardHeader>
              <CardContent className="pb-4">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.enrollmentTrend} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      formatter={(v: number) => [v, "Enrollments"]}
                      contentStyle={{ fontSize: 12 }}
                    />
                    <Bar dataKey="newEnrollments" name="New Enrollments" fill="#6366f1" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          {data.careTrend && data.careTrend.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-headline font-bold">Care Minutes Logged — Last 6 Months</CardTitle>
              </CardHeader>
              <CardContent className="pb-4">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.careTrend} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      formatter={(v: number, name: string) => [
                        name === "totalMinutes" ? fmtMins(v) : v,
                        name === "totalMinutes" ? "Care Time" : "Patients"
                      ]}
                      contentStyle={{ fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="totalMinutes" name="Care Time (min)" fill="#14b8a6" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="patientCount" name="Patients Served" fill="#94a3b8" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Top Risk Patients */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-headline font-bold">Top 10 Highest-Risk Patients</CardTitle>
            <div className="flex gap-1">
              {filterProgram !== "all" && <Badge variant="outline" className="text-xs">{filterProgram}</Badge>}
            </div>
          </div>
        </CardHeader>
        <CardContent className="pb-2">
          {filteredRiskPatients.length === 0 ? (
            <p className="text-sm text-slate-400 italic py-4 text-center">No high-risk patients match the current filters.</p>
          ) : (
            <div>
              <div className="grid grid-cols-7 text-xs font-bold text-on-surface-variant uppercase tracking-wider pb-2 px-1 bg-surface-container-low/50 rounded-lg">
                <span className="col-span-2 py-2 px-1">Patient</span>
                <span className="py-2 px-1">MRN</span>
                <span className="py-2 px-1">Risk</span>
                <span className="py-2 px-1">Engagement</span>
                <span className="py-2 px-1">Care Manager</span>
                <span className="py-2 px-1">Programs</span>
              </div>
              {filteredRiskPatients.map(p => (
                <div key={p.id} className="grid grid-cols-7 items-center py-2.5 px-1 hover:bg-surface-container-low transition-colors rounded-md">
                  <div className="col-span-2">
                    {onOpenPatient ? (
                      <button
                        onClick={() => onOpenPatient(p.id)}
                        className="text-sm font-bold font-headline text-blue-600 hover:underline cursor-pointer text-left"
                      >
                        {p.lastName}, {p.firstName}
                      </button>
                    ) : (
                      <Link href={`${patientLinkBase}/patients/${p.id}`}>
                        <span className="text-sm font-bold font-headline text-blue-600 hover:underline cursor-pointer">
                          {p.lastName}, {p.firstName}
                        </span>
                      </Link>
                    )}
                  </div>
                  <span className="text-xs font-mono text-slate-500">{p.mrn || "—"}</span>
                  <div className="flex items-center gap-1">
                    {riskBadge(p.riskLevel)}
                    {p.riskScore != null && <span className="text-[10px] text-slate-400 font-mono">{p.riskScore}/10</span>}
                  </div>
                  <div>
                    {p.engagementScore != null ? (
                      <div className="flex items-center gap-1">
                        <div className={`w-2 h-2 rounded-full ${
                          p.engagementScore >= 7 ? "bg-green-500" :
                          p.engagementScore >= 4 ? "bg-amber-400" : "bg-red-400"
                        }`} />
                        <span className="text-xs font-mono">{p.engagementScore}/10</span>
                      </div>
                    ) : <span className="text-xs text-slate-300">—</span>}
                  </div>
                  <div className="flex items-center gap-1 min-w-0">
                    {p.careManagerName ? (
                      <>
                        <UserCheck className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="text-xs text-slate-600 truncate">{p.careManagerName}</span>
                      </>
                    ) : (
                      <span className="text-xs text-slate-300">Unassigned</span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(p.programTypes || []).map(pt => (
                      <span key={pt} className="rounded-full px-3 py-1 text-xs font-bold bg-blue-50 text-blue-700">{pt}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
