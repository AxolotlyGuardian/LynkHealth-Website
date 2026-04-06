import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend, Cell, PieChart, Pie,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  TrendingUp, TrendingDown, Users, ShieldCheck, Target, AlertTriangle,
  Clock, BarChart3, Activity, DollarSign, FileSpreadsheet, Download,
  ArrowUpRight, ArrowDownRight, Minus, Code2, ChevronLeft,
} from "lucide-react";
import { Link } from "wouter";

interface RevenueProjection {
  totalActivePatients: number;
  totalBillablePatients: number;
  totalProjectedRevenue: number;
  npMultiplier?: number;
  byProgram: Record<string, number>;
  byCode: Record<string, { count: number; revenue: number }>;
  patients: Array<{
    patientId: number;
    patientName: string;
    mrn: string | null;
    programs: string[];
    minutesThisMonth: number;
    qualifiedCodes: Array<{ code: string; label: string; rate: number }>;
    projectedRevenue: number;
  }>;
}

interface PanelData {
  statusDistribution: { status: string; count: number }[];
  riskDistribution: { riskLevel: string | null; count: number }[];
  programMix: { programType: string; count: number }[];
  avgRiskScore: string;
  avgEngagementScore: string;
}

interface QualityData {
  totalActivePatients: number;
  consentRate: number;
  sdohScreeningRate: number;
  goalCompletionRate: number;
  totalGoals: number;
  metGoals: number;
}

interface ChurnRiskPatient {
  id: number;
  firstName: string;
  lastName: string;
  mrn: string | null;
  riskScore: number | null;
  riskLevel: string | null;
  engagementScore: number | null;
}

interface StaffMember {
  userId: number;
  name: string;
  minutesThisMonth: number;
  sessionCount: number;
  tasksCompleted: number;
}

interface TimeTrend {
  month: string;
  totalMinutes: number;
  sessionCount: number;
  uniquePatients: number;
}

interface BillingReport {
  month: string;
  prevMonth: string;
  npMultiplier?: number;
  summary: {
    totalPatients: number;
    totalBillablePatients: number;
    totalProjectedRevenue: number;
    prevMonthRevenue: number;
    revenueChange: number;
    revenueChangePct: number | null;
  };
  byCptCode: Array<{
    cptCode: string;
    description: string;
    program: string;
    patientCount: number;
    projectedRevenue: number;
    prevPatientCount: number;
    prevRevenue: number;
    change: number;
    changePct: number | null;
    ratePerPatient: number;
  }>;
  patients: Array<{
    patientId: number;
    patientName: string;
    mrn: string | null;
    programs: string[];
    minutesLogged: number;
    cptCode: string;
    description: string;
    program: string;
    projectedRevenue: number;
  }>;
}

interface CptTrendSeries {
  cptCode: string;
  description: string;
  program: string;
  rate: number;
  data: { month: string; patientCount: number; revenue: number }[];
}

interface CptTrendData {
  months: string[];
  series: CptTrendSeries[];
  npMultiplier?: number;
  totalsByCode: Record<string, {
    curr: { patientCount: number; revenue: number };
    prev: { patientCount: number; revenue: number };
    totalPatients: number;
    totalRevenue: number;
  }>;
}

const STATUS_COLORS: Record<string, string> = {
  active: "#3b82f6",
  eligible: "#f59e0b",
  inactive: "#94a3b8",
  unenrolled: "#e2e8f0",
};

const RISK_COLORS: Record<string, string> = {
  low: "#22c55e",
  moderate: "#f59e0b",
  high: "#ef4444",
  critical: "#7c3aed",
};

const PROGRAM_COLORS = ["#3b82f6", "#22c55e", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4"];

const PROGRAM_BADGE_COLORS: Record<string, string> = {
  CCM: "bg-blue-100 text-blue-700",
  RPM: "bg-green-100 text-green-700",
  BHI: "bg-purple-100 text-purple-700",
  TCM: "bg-amber-100 text-amber-700",
  APCM: "bg-cyan-100 text-cyan-700",
  PCM: "bg-pink-100 text-pink-700",
};

function MetricCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType; label: string; value: string | number; sub?: string; color: string;
}) {
  return (
    <Card>
      <CardContent className="pt-4 pb-3">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg bg-slate-50`}>
            <Icon className={`w-4 h-4 ${color}`} />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">{label}</p>
            <p className={`text-2xl font-bold ${color}`}>{value}</p>
            {sub && <p className="text-xs text-slate-400">{sub}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function RateGauge({ value, label, color }: { value: number; label: string; color: string }) {
  const pct = Math.round(value);
  const r = 36;
  const circ = 2 * Math.PI * r;
  const dash = (pct / 100) * circ;
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="90" height="90" viewBox="0 0 90 90">
        <circle cx="45" cy="45" r={r} fill="none" stroke="#e2e8f0" strokeWidth="8" />
        <circle
          cx="45" cy="45" r={r} fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
          transform="rotate(-90 45 45)"
        />
        <text x="45" y="50" textAnchor="middle" fontSize="16" fontWeight="700" fill="#1e293b">{pct}%</text>
      </svg>
      <p className="text-xs text-slate-500 font-medium text-center">{label}</p>
    </div>
  );
}

function ChangeChip({ pct, change }: { pct: number | null; change: number }) {
  if (pct === null || change === 0) return <span className="text-xs text-slate-400 flex items-center gap-0.5"><Minus className="w-3 h-3" />—</span>;
  if (change > 0) return (
    <span className="text-xs text-green-600 font-medium flex items-center gap-0.5">
      <ArrowUpRight className="w-3 h-3" />+{pct}%
    </span>
  );
  return (
    <span className="text-xs text-red-500 font-medium flex items-center gap-0.5">
      <ArrowDownRight className="w-3 h-3" />{pct}%
    </span>
  );
}

function fmtDollars(cents: number) {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function fmtMonthLabel(ym: string) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  const d = new Date(parseInt(y), parseInt(m) - 1, 1);
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function downloadCsv(rows: BillingReport["patients"], month: string) {
  const headers = ["Patient Name", "MRN", "Program", "Minutes Logged", "CPT Code", "Description", "Projected Revenue"];
  const lines = [
    headers.join(","),
    ...rows.map(r => [
      `"${r.patientName}"`,
      r.mrn || "",
      r.program,
      r.minutesLogged,
      r.cptCode,
      `"${r.description}"`,
      (r.projectedRevenue / 100).toFixed(2),
    ].join(",")),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `billing-report-${month}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const CPT_LINE_COLORS: Record<string, string> = {
  "99490": "#3b82f6",  // blue — CCM base
  "99439": "#93c5fd",  // sky — CCM add-on
  "99487": "#1e3a8a",  // indigo — complex CCM
  "99457": "#22c55e",  // green — RPM time
  "99458": "#86efac",  // emerald — RPM add-on
  "99454": "#0d9488",  // teal — RPM device
  "99484": "#8b5cf6",  // purple — BHI
};

export default function ClinicalAnalytics() {
  const [billingMonth, setBillingMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [cptMonths, setCptMonths] = useState(12);

  const { data: panel, isLoading: panelLoading } = useQuery<PanelData>({
    queryKey: ["/api/clinical/analytics/panel"],
    queryFn: () => apiRequest("GET", "/api/clinical/analytics/panel").then(r => r.json()),
  });

  const { data: quality, isLoading: qualityLoading } = useQuery<QualityData>({
    queryKey: ["/api/clinical/analytics/quality"],
    queryFn: () => apiRequest("GET", "/api/clinical/analytics/quality").then(r => r.json()),
  });

  const { data: churnRisk = [], isLoading: churnLoading } = useQuery<ChurnRiskPatient[]>({
    queryKey: ["/api/clinical/analytics/churn-risk"],
    queryFn: () => apiRequest("GET", "/api/clinical/analytics/churn-risk").then(r => r.json()),
  });

  const { data: staff = [], isLoading: staffLoading } = useQuery<StaffMember[]>({
    queryKey: ["/api/clinical/analytics/staff"],
    queryFn: () => apiRequest("GET", "/api/clinical/analytics/staff").then(r => r.json()),
  });

  const { data: timeTrend = [], isLoading: trendLoading } = useQuery<TimeTrend[]>({
    queryKey: ["/api/clinical/analytics/time-trend"],
    queryFn: () => apiRequest("GET", "/api/clinical/analytics/time-trend").then(r => r.json()),
  });

  const { data: revenue, isLoading: revenueLoading } = useQuery<RevenueProjection>({
    queryKey: ["/api/clinical/revenue-projections"],
    queryFn: () => apiRequest("GET", "/api/clinical/revenue-projections").then(r => r.json()),
  });

  const { data: billingReport, isLoading: billingLoading } = useQuery<BillingReport>({
    queryKey: ["/api/clinical/analytics/billing-report", billingMonth],
    queryFn: () => apiRequest("GET", `/api/clinical/analytics/billing-report?month=${billingMonth}`).then(r => r.json()),
  });

  const { data: cptTrends, isLoading: cptLoading } = useQuery<CptTrendData>({
    queryKey: ["/api/clinical/analytics/cpt-trends", cptMonths],
    queryFn: () => apiRequest("GET", `/api/clinical/analytics/cpt-trends?months=${cptMonths}`).then(r => r.json()),
  });

  const totalPatients = panel?.statusDistribution.reduce((s, r) => s + Number(r.count), 0) ?? 0;
  const activeCount = panel?.statusDistribution.find(r => r.status === "active")?.count ?? 0;

  const riskData = panel?.riskDistribution.map(r => ({
    name: (r.riskLevel ?? "unknown").charAt(0).toUpperCase() + (r.riskLevel ?? "unknown").slice(1),
    value: Number(r.count),
    color: RISK_COLORS[r.riskLevel ?? ""] ?? "#94a3b8",
  })) ?? [];

  const programData = panel?.programMix.map((p, i) => ({
    name: p.programType,
    patients: Number(p.count),
    fill: PROGRAM_COLORS[i % PROGRAM_COLORS.length],
  })) ?? [];

  const trendData = timeTrend.map(t => ({
    month: t.month,
    Minutes: Number(t.totalMinutes),
    Sessions: Number(t.sessionCount),
    Patients: Number(t.uniquePatients),
  }));

  const cptBreakdown = revenue ? Object.entries(revenue.byCode).map(([code, d]) => ({
    code,
    patients: d.count,
    revenue: d.revenue,
  })).sort((a, b) => b.revenue - a.revenue) : [];

  const programBreakdown = revenue ? Object.entries(revenue.byProgram).map(([prog, rev]) => ({
    name: prog,
    revenue: rev,
  })).sort((a, b) => b.revenue - a.revenue) : [];

  const bs = billingReport?.summary;

  return (
    <div className="p-6 space-y-4">
      <div>
        <Link href="/clinical/dashboard" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-blue-600 mb-3 transition-colors">
          <ChevronLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-blue-600" />
          Clinical Analytics
        </h1>
        <p className="text-slate-500 text-sm mt-1">Panel composition, quality metrics, staff productivity, and billing intelligence</p>
      </div>

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="w-full grid grid-cols-3 mb-4">
          <TabsTrigger value="overview" className="gap-1.5">
            <Activity className="w-3.5 h-3.5" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="cpt-review" className="gap-1.5">
            <Code2 className="w-3.5 h-3.5" />
            CPT Trends
          </TabsTrigger>
          <TabsTrigger value="billing" className="gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Billing Report
          </TabsTrigger>
        </TabsList>

        {/* ── OVERVIEW TAB ─────────────────────────────────────────────────── */}
        <TabsContent value="overview" className="space-y-6 mt-0">
          {/* KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {panelLoading ? (
              Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-24" />)
            ) : (
              <>
                <MetricCard icon={Users} label="Total Patients" value={totalPatients} sub={`${activeCount} active`} color="text-blue-600" />
                <MetricCard icon={Activity} label="Avg Risk Score" value={panel?.avgRiskScore ?? "—"} sub="across active patients" color="text-red-500" />
                <MetricCard icon={TrendingUp} label="Avg Engagement" value={panel?.avgEngagementScore ?? "—"} sub="1–10 scale" color="text-amber-500" />
                <MetricCard icon={AlertTriangle} label="Churn Risk" value={churnRisk.length} sub="patients needing outreach" color="text-orange-500" />
              </>
            )}
          </div>

          {/* Quality Metrics */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-green-600" />
                Care Quality Metrics
              </CardTitle>
            </CardHeader>
            <CardContent>
              {qualityLoading ? (
                <Skeleton className="h-28 w-full" />
              ) : (
                <div className="flex flex-wrap gap-8 justify-around py-2">
                  <RateGauge value={quality?.consentRate ?? 0} label="Consent Rate" color="#22c55e" />
                  <RateGauge value={quality?.sdohScreeningRate ?? 0} label="SDOH Screened" color="#3b82f6" />
                  <RateGauge value={quality?.goalCompletionRate ?? 0} label="Goals Achieved" color="#8b5cf6" />
                  <div className="flex flex-col items-center justify-center gap-1">
                    <p className="text-3xl font-bold text-slate-900">{quality?.metGoals ?? 0}</p>
                    <p className="text-xs text-slate-500">of {quality?.totalGoals ?? 0} goals met</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Panel Composition + Program Mix */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-slate-600">Patient Status Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                {panelLoading ? <Skeleton className="h-48 w-full" /> : (
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie data={panel?.statusDistribution.map(r => ({ name: r.status, value: Number(r.count) }))} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                        {panel?.statusDistribution.map((r, i) => (
                          <Cell key={i} fill={STATUS_COLORS[r.status] ?? "#cbd5e1"} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-slate-600">Active Program Mix</CardTitle>
              </CardHeader>
              <CardContent>
                {panelLoading ? <Skeleton className="h-48 w-full" /> : (
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={programData} layout="vertical" margin={{ left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis type="number" tick={{ fontSize: 11 }} />
                      <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} width={55} />
                      <Tooltip />
                      <Bar dataKey="patients" radius={[0, 4, 4, 0]}>
                        {programData.map((p, i) => <Cell key={i} fill={p.fill} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Risk Distribution */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-slate-600">Risk Level Distribution (Active Patients)</CardTitle>
            </CardHeader>
            <CardContent>
              {panelLoading ? <Skeleton className="h-40 w-full" /> : riskData.length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center">No risk scores computed yet. Use "Compute Risk" on patient charts.</p>
              ) : (
                <ResponsiveContainer width="100%" height={160}>
                  <BarChart data={riskData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                      {riskData.map((d, i) => <Cell key={i} fill={d.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Care Time Trend */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" />
                Care Time Trend — Last 6 Months
              </CardTitle>
            </CardHeader>
            <CardContent>
              {trendLoading ? <Skeleton className="h-56 w-full" /> : trendData.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">No time log data available yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line yAxisId="left" type="monotone" dataKey="Minutes" stroke="#3b82f6" strokeWidth={2} dot={{ r: 4 }} />
                    <Line yAxisId="right" type="monotone" dataKey="Patients" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 4 }} strokeDasharray="4 2" />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Staff Productivity */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Target className="w-4 h-4 text-blue-600" />
                Staff Productivity — This Month
              </CardTitle>
            </CardHeader>
            <CardContent>
              {staffLoading ? <Skeleton className="h-40 w-full" /> : staff.length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center">No staff time logged this month.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-slate-500 text-left border-b">
                        <th className="pb-2 font-medium">Staff Member</th>
                        <th className="pb-2 font-medium text-right">Minutes</th>
                        <th className="pb-2 font-medium text-right">Sessions</th>
                        <th className="pb-2 font-medium text-right">Tasks Done</th>
                        <th className="pb-2 font-medium">Efficiency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {staff.map((s, i) => {
                        const effPct = Math.min(100, Math.round((s.minutesThisMonth / 600) * 100));
                        return (
                          <tr key={i} className="border-b border-slate-50 hover:bg-slate-50">
                            <td className="py-2 font-medium text-slate-800">{s.name}</td>
                            <td className="py-2 text-right text-slate-600">{s.minutesThisMonth}</td>
                            <td className="py-2 text-right text-slate-600">{s.sessionCount}</td>
                            <td className="py-2 text-right text-slate-600">{s.tasksCompleted}</td>
                            <td className="py-2 pl-4">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                  <div className="h-full bg-blue-500 rounded-full" style={{ width: `${effPct}%` }} />
                                </div>
                                <span className="text-xs text-slate-400 w-8">{effPct}%</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Revenue Projections */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-green-600" />
                Monthly Revenue Projections
                {revenue?.npMultiplier === 0.85 && (
                  <span className="ml-auto text-xs font-normal bg-amber-100 text-amber-700 border border-amber-200 rounded-full px-2 py-0.5">
                    NP Practice — 85% Medicare Allowable
                  </span>
                )}
              </CardTitle>
              <p className="text-xs text-slate-400">Estimated billable revenue based on time logged this month and CPT qualification thresholds</p>
            </CardHeader>
            <CardContent>
              {revenueLoading ? <Skeleton className="h-64 w-full" /> : !revenue ? (
                <p className="text-sm text-slate-400 py-8 text-center">Unable to load revenue data.</p>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-green-50 border border-green-100 rounded-lg p-3 text-center">
                      <p className="text-xs text-green-600 font-medium">Projected Revenue</p>
                      <p className="text-2xl font-bold text-green-700">{fmtDollars(revenue.totalProjectedRevenue)}</p>
                    </div>
                    <div className="bg-blue-50 border border-blue-100 rounded-lg p-3 text-center">
                      <p className="text-xs text-blue-600 font-medium">Billable Patients</p>
                      <p className="text-2xl font-bold text-blue-700">{revenue.totalBillablePatients}</p>
                      <p className="text-xs text-blue-400">of {revenue.totalActivePatients} active</p>
                    </div>
                    <div className="bg-purple-50 border border-purple-100 rounded-lg p-3 text-center">
                      <p className="text-xs text-purple-600 font-medium">Avg / Billable Patient</p>
                      <p className="text-2xl font-bold text-purple-700">
                        {revenue.totalBillablePatients > 0 ? fmtDollars(Math.round(revenue.totalProjectedRevenue / revenue.totalBillablePatients)) : "$0"}
                      </p>
                    </div>
                    <div className="bg-amber-50 border border-amber-100 rounded-lg p-3 text-center">
                      <p className="text-xs text-amber-600 font-medium">Billing Rate</p>
                      <p className="text-2xl font-bold text-amber-700">
                        {revenue.totalActivePatients > 0 ? Math.round((revenue.totalBillablePatients / revenue.totalActivePatients) * 100) : 0}%
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <h4 className="text-sm font-medium text-slate-700 mb-2">Revenue by CPT Code</h4>
                      {cptBreakdown.length === 0 ? (
                        <p className="text-xs text-slate-400">No billable codes qualified yet.</p>
                      ) : (
                        <div className="space-y-2">
                          {cptBreakdown.map(c => (
                            <div key={c.code} className="flex items-center justify-between bg-slate-50 rounded px-3 py-2">
                              <div>
                                <span className="font-mono text-sm font-medium text-slate-800">{c.code}</span>
                                <span className="text-xs text-slate-400 ml-2">{c.patients} patient{c.patients !== 1 ? "s" : ""}</span>
                              </div>
                              <span className="font-semibold text-sm text-green-700">{fmtDollars(c.revenue)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <div>
                      <h4 className="text-sm font-medium text-slate-700 mb-2">Revenue by Program</h4>
                      {programBreakdown.length === 0 ? (
                        <p className="text-xs text-slate-400">No program revenue yet.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height={160}>
                          <BarChart data={programBreakdown} layout="vertical" margin={{ left: 8 }}>
                            <CartesianGrid strokeDasharray="3 3" />
                            <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `$${(v / 100).toLocaleString()}`} />
                            <YAxis dataKey="name" type="category" tick={{ fontSize: 11 }} width={55} />
                            <Tooltip formatter={(v: number) => fmtDollars(v)} />
                            <Bar dataKey="revenue" radius={[0, 4, 4, 0]} fill="#22c55e" />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </div>

                  {revenue.patients.length > 0 && (
                    <div>
                      <h4 className="text-sm font-medium text-slate-700 mb-2">Top Patients by Projected Revenue</h4>
                      <div className="overflow-x-auto max-h-72 overflow-y-auto">
                        <table className="w-full text-sm">
                          <thead className="sticky top-0 bg-white">
                            <tr className="text-slate-500 text-left border-b">
                              <th className="pb-2 font-medium">Patient</th>
                              <th className="pb-2 font-medium">Programs</th>
                              <th className="pb-2 font-medium text-right">Minutes</th>
                              <th className="pb-2 font-medium">CPT Codes</th>
                              <th className="pb-2 font-medium text-right">Revenue</th>
                            </tr>
                          </thead>
                          <tbody>
                            {revenue.patients.map(p => (
                              <tr key={p.patientId} className="border-b border-slate-50 hover:bg-slate-50">
                                <td className="py-2">
                                  <Link href={`/clinical/patients/${p.patientId}`} className="font-medium text-slate-800 hover:text-blue-600">
                                    {p.patientName}
                                  </Link>
                                  {p.mrn && <span className="text-xs text-slate-400 ml-1">({p.mrn})</span>}
                                </td>
                                <td className="py-2">
                                  <div className="flex gap-1 flex-wrap">
                                    {p.programs.map(pr => (
                                      <Badge key={pr} variant="outline" className="text-xs">{pr}</Badge>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-2 text-right text-slate-600">{p.minutesThisMonth}</td>
                                <td className="py-2">
                                  <div className="flex gap-1 flex-wrap">
                                    {p.qualifiedCodes.map((c, i) => (
                                      <Badge key={i} className="text-xs bg-green-100 text-green-700">{c.code}</Badge>
                                    ))}
                                    {p.qualifiedCodes.length === 0 && <span className="text-xs text-slate-400">—</span>}
                                  </div>
                                </td>
                                <td className="py-2 text-right font-semibold text-green-700">{fmtDollars(p.projectedRevenue)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Churn Risk Patients */}
          {churnRisk.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-orange-500" />
                  Patients at Risk of Disengagement
                  <Badge className="bg-orange-100 text-orange-700 ml-1">{churnRisk.length}</Badge>
                </CardTitle>
                <p className="text-xs text-slate-400">Active patients with engagement score ≤ 3 — consider proactive outreach</p>
              </CardHeader>
              <CardContent>
                {churnLoading ? <Skeleton className="h-32 w-full" /> : (
                  <div className="space-y-2">
                    {churnRisk.map(p => (
                      <div key={p.id} className="flex items-center justify-between p-2 rounded-lg border border-orange-100 bg-orange-50">
                        <div>
                          <Link href={`/clinical/patients/${p.id}`} className="font-medium text-slate-800 hover:text-blue-600 text-sm">
                            {p.firstName} {p.lastName}
                          </Link>
                          {p.mrn && <span className="text-xs text-slate-400 ml-2">MRN: {p.mrn}</span>}
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          {p.riskLevel && (
                            <span className={`px-2 py-0.5 rounded-full font-medium ${
                              p.riskLevel === "high" || p.riskLevel === "critical" ? "bg-red-100 text-red-700" :
                              p.riskLevel === "moderate" ? "bg-amber-100 text-amber-700" :
                              "bg-green-100 text-green-700"
                            }`}>{p.riskLevel} risk</span>
                          )}
                          <span className="text-slate-500">
                            Engagement: <strong>{p.engagementScore ?? "—"}</strong>/10
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ── CPT CODE REVIEW TAB ──────────────────────────────────────────── */}
        <TabsContent value="cpt-review" className="space-y-5 mt-0">
          {/* Header row with month selector */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Code2 className="w-4 h-4 text-blue-600" />
                CPT Code Growth Trends
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Monthly qualified patient counts and projected revenue per billing code</p>
            </div>
            <div className="flex gap-2">
              {[6, 12].map(n => (
                <Button
                  key={n}
                  size="sm"
                  variant={cptMonths === n ? "default" : "outline"}
                  onClick={() => setCptMonths(n)}
                  className="text-xs h-7 px-3"
                >
                  {n}mo
                </Button>
              ))}
            </div>
          </div>

          {cptLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-72 w-full" />
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : !cptTrends || cptTrends.series.length === 0 ? (
            <Card>
              <CardContent className="py-16 text-center text-slate-400">
                <Code2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium">No CPT qualification data found</p>
                <p className="text-xs mt-1">This appears when no patients have logged time via ThoroughCare in the selected period.</p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* KPI summary cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <Card>
                  <CardContent className="pt-4 pb-3">
                    <p className="text-xs text-slate-500 font-medium">Active Codes</p>
                    <p className="text-2xl font-bold text-blue-600">{cptTrends.series.length}</p>
                    <p className="text-xs text-slate-400">billing codes tracked</p>
                  </CardContent>
                </Card>
                {(() => {
                  const topCode = cptTrends.series[0];
                  const t = cptTrends.totalsByCode[topCode?.cptCode];
                  return (
                    <Card>
                      <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-slate-500 font-medium">Highest Volume</p>
                        <p className="text-2xl font-bold text-green-600 font-mono">{topCode?.cptCode ?? "—"}</p>
                        <p className="text-xs text-slate-400">{t?.totalPatients.toLocaleString() ?? 0} patient-months</p>
                      </CardContent>
                    </Card>
                  );
                })()}
                {(() => {
                  const growing = cptTrends.series.filter(s => {
                    const t = cptTrends.totalsByCode[s.cptCode];
                    return t && t.curr.patientCount > t.prev.patientCount;
                  });
                  return (
                    <Card>
                      <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-slate-500 font-medium">Growing Codes</p>
                        <p className="text-2xl font-bold text-emerald-600">{growing.length}</p>
                        <p className="text-xs text-slate-400">vs prior month</p>
                      </CardContent>
                    </Card>
                  );
                })()}
                {(() => {
                  const totalRevThisMonth = cptTrends.series.reduce((s, ser) => {
                    return s + (cptTrends.totalsByCode[ser.cptCode]?.curr.revenue ?? 0);
                  }, 0);
                  return (
                    <Card>
                      <CardContent className="pt-4 pb-3">
                        <p className="text-xs text-slate-500 font-medium">This Month Revenue</p>
                        <p className="text-2xl font-bold text-slate-800">{fmtDollars(totalRevThisMonth)}</p>
                        <p className="text-xs text-slate-400">projected across all codes</p>
                      </CardContent>
                    </Card>
                  );
                })()}
              </div>

              {/* Patient count trend — multi-line chart */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-500" />
                    Patients Qualifying per CPT Code — Last {cptMonths} Months
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {(() => {
                    const chartData = cptTrends.months.map(m => {
                      const row: Record<string, number | string> = { month: fmtMonthLabel(m).replace(/\s\d{4}$/, "") + " '" + m.slice(2, 4) };
                      for (const s of cptTrends.series) {
                        const d = s.data.find(d => d.month === m);
                        row[s.cptCode] = d?.patientCount ?? 0;
                      }
                      return row;
                    });
                    return (
                      <ResponsiveContainer width="100%" height={260}>
                        <LineChart data={chartData} margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} allowDecimals={false} />
                          <Tooltip formatter={(v: number, name: string) => [`${v} patients`, name]} />
                          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                          {cptTrends.series.map(s => (
                            <Line
                              key={s.cptCode}
                              type="monotone"
                              dataKey={s.cptCode}
                              stroke={CPT_LINE_COLORS[s.cptCode] ?? "#94a3b8"}
                              strokeWidth={2}
                              dot={false}
                              activeDot={{ r: 4 }}
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    );
                  })()}
                </CardContent>
              </Card>

              {/* Revenue trend — stacked bar chart */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-green-500" />
                    Projected Revenue per CPT Code — Last {cptMonths} Months
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {(() => {
                    const chartData = cptTrends.months.map(m => {
                      const row: Record<string, number | string> = { month: fmtMonthLabel(m).replace(/\s\d{4}$/, "") + " '" + m.slice(2, 4) };
                      for (const s of cptTrends.series) {
                        const d = s.data.find(d => d.month === m);
                        row[s.cptCode] = d ? Math.round(d.revenue / 100) : 0;
                      }
                      return row;
                    });
                    return (
                      <ResponsiveContainer width="100%" height={240}>
                        <BarChart data={chartData} margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} />
                          <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickFormatter={(v) => `$${v.toLocaleString()}`} />
                          <Tooltip formatter={(v: number, name: string) => [`$${v.toLocaleString()}`, name]} />
                          <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                          {cptTrends.series.map(s => (
                            <Bar key={s.cptCode} dataKey={s.cptCode} stackId="rev" fill={CPT_LINE_COLORS[s.cptCode] ?? "#94a3b8"} />
                          ))}
                        </BarChart>
                      </ResponsiveContainer>
                    );
                  })()}
                </CardContent>
              </Card>

              {/* Summary table per CPT code */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-slate-400" />
                    Code Summary
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b border-slate-100 bg-slate-50">
                        <tr>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">CPT Code</th>
                          <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Description</th>
                          <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Program</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Rate</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Prior Month Pts</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">This Month Pts</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Change</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">This Month Rev</th>
                          <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Period Total Rev</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {cptTrends.series.map(s => {
                          const t = cptTrends.totalsByCode[s.cptCode];
                          const change = t ? t.curr.patientCount - t.prev.patientCount : 0;
                          const color = CPT_LINE_COLORS[s.cptCode] ?? "#94a3b8";
                          return (
                            <tr key={s.cptCode} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5">
                                <span className="font-mono font-bold text-slate-800 text-sm" style={{ color }}>
                                  {s.cptCode}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-slate-600 text-xs">{s.description}</td>
                              <td className="px-4 py-2.5 text-center">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${PROGRAM_BADGE_COLORS[s.program] ?? "bg-slate-100 text-slate-600"}`}>
                                  {s.program}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right text-slate-500 text-xs">{fmtDollars(s.rate)}</td>
                              <td className="px-4 py-2.5 text-right text-slate-600">{t?.prev.patientCount ?? 0}</td>
                              <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{t?.curr.patientCount ?? 0}</td>
                              <td className="px-4 py-2.5 text-right">
                                {change === 0 ? (
                                  <span className="text-xs text-slate-400 flex items-center justify-end gap-0.5"><Minus className="w-3 h-3" />—</span>
                                ) : change > 0 ? (
                                  <span className="text-xs text-green-600 font-medium flex items-center justify-end gap-0.5">
                                    <ArrowUpRight className="w-3 h-3" />+{change}
                                  </span>
                                ) : (
                                  <span className="text-xs text-red-500 font-medium flex items-center justify-end gap-0.5">
                                    <ArrowDownRight className="w-3 h-3" />{change}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right font-semibold text-green-700">{fmtDollars(t?.curr.revenue ?? 0)}</td>
                              <td className="px-4 py-2.5 text-right text-slate-600">{fmtDollars(t?.totalRevenue ?? 0)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="border-t-2 border-slate-200 bg-slate-50">
                        <tr>
                          <td colSpan={7} className="px-4 py-2.5 text-xs font-semibold text-slate-500">Totals</td>
                          <td className="px-4 py-2.5 text-right font-bold text-green-700">
                            {fmtDollars(cptTrends.series.reduce((s, ser) => s + (cptTrends.totalsByCode[ser.cptCode]?.curr.revenue ?? 0), 0))}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-slate-700">
                            {fmtDollars(cptTrends.series.reduce((s, ser) => s + (cptTrends.totalsByCode[ser.cptCode]?.totalRevenue ?? 0), 0))}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </CardContent>
              </Card>

              <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
                <TrendingUp className="w-4 h-4 mt-0.5 shrink-0" />
                <p>
                  <strong>Note:</strong> Figures above are <em>projected</em> — patients qualify for codes based on TC time logged and program enrollment thresholds.
                  Actual billed amounts depend on claim submission and payer adjudication.
                </p>
              </div>
            </>
          )}
        </TabsContent>

        {/* ── BILLING REPORT TAB ───────────────────────────────────────────── */}
        <TabsContent value="billing" className="space-y-5 mt-0">
          {/* Header row */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
                <FileSpreadsheet className="w-5 h-5 text-green-600" />
                Billing Report
                {billingReport && (
                  <span className="text-sm font-normal text-slate-400 ml-1">
                    — {fmtMonthLabel(billingReport.month)}
                  </span>
                )}
                {billingReport?.npMultiplier === 0.85 && (
                  <span className="text-xs font-normal bg-amber-100 text-amber-700 border border-amber-200 rounded-full px-2 py-0.5">
                    NP Practice — 85% Medicare Allowable
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Projected CPT code billing based on enrolled programs and time logged.
                {billingReport?.prevMonth && ` Compared with ${fmtMonthLabel(billingReport.prevMonth)}.`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500 font-medium">Month:</label>
              <input
                type="month"
                value={billingMonth}
                onChange={e => setBillingMonth(e.target.value)}
                className="text-sm border border-slate-200 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {billingReport && billingReport.patients.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 h-8 text-xs"
                  onClick={() => downloadCsv(billingReport.patients, billingReport.month)}
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </Button>
              )}
            </div>
          </div>

          {billingLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-24" />)}
              </div>
              <Skeleton className="h-48 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : !billingReport ? (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-slate-400 text-sm">Unable to load billing report data.</p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Summary KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-green-50 border border-green-100 rounded-lg p-3">
                  <p className="text-xs text-green-600 font-medium">Projected Revenue</p>
                  <p className="text-2xl font-bold text-green-700">{fmtDollars(bs?.totalProjectedRevenue ?? 0)}</p>
                  <div className="mt-1">
                    <ChangeChip pct={bs?.revenueChangePct ?? null} change={bs?.revenueChange ?? 0} />
                    <span className="text-xs text-slate-400 ml-1">vs prior month</span>
                  </div>
                </div>
                <div className="bg-blue-50 border border-blue-100 rounded-lg p-3">
                  <p className="text-xs text-blue-600 font-medium">Billable Patients</p>
                  <p className="text-2xl font-bold text-blue-700">{bs?.totalBillablePatients ?? 0}</p>
                  <p className="text-xs text-blue-400">of {bs?.totalPatients ?? 0} active</p>
                </div>
                <div className="bg-purple-50 border border-purple-100 rounded-lg p-3">
                  <p className="text-xs text-purple-600 font-medium">Avg / Billable Patient</p>
                  <p className="text-2xl font-bold text-purple-700">
                    {(bs?.totalBillablePatients ?? 0) > 0
                      ? fmtDollars(Math.round((bs?.totalProjectedRevenue ?? 0) / (bs?.totalBillablePatients ?? 1)))
                      : "—"}
                  </p>
                </div>
                <div className="bg-amber-50 border border-amber-100 rounded-lg p-3">
                  <p className="text-xs text-amber-600 font-medium">Billing Rate</p>
                  <p className="text-2xl font-bold text-amber-700">
                    {(bs?.totalPatients ?? 0) > 0
                      ? `${Math.round(((bs?.totalBillablePatients ?? 0) / (bs?.totalPatients ?? 1)) * 100)}%`
                      : "—"}
                  </p>
                  <p className="text-xs text-amber-400">{bs?.totalBillablePatients ?? 0} of {bs?.totalPatients ?? 0} qualify</p>
                </div>
              </div>

              {/* CPT Code Summary Table */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-slate-700 flex items-center gap-2">
                    <DollarSign className="w-4 h-4 text-green-600" />
                    CPT Code Summary — {fmtMonthLabel(billingReport.month)}
                  </CardTitle>
                  <p className="text-xs text-slate-400">Month-over-month comparison vs {fmtMonthLabel(billingReport.prevMonth)}</p>
                </CardHeader>
                <CardContent>
                  {billingReport.byCptCode.length === 0 ? (
                    <p className="text-sm text-slate-400 py-6 text-center">No billable CPT codes qualified for this month yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-slate-500 text-left border-b text-xs uppercase tracking-wide">
                            <th className="pb-2 font-medium">CPT Code</th>
                            <th className="pb-2 font-medium">Description</th>
                            <th className="pb-2 font-medium">Program</th>
                            <th className="pb-2 font-medium text-right"># Patients</th>
                            <th className="pb-2 font-medium text-right">Rate/Patient</th>
                            <th className="pb-2 font-medium text-right">Projected Revenue</th>
                            <th className="pb-2 font-medium text-right">Prior Month</th>
                            <th className="pb-2 font-medium text-right">Change</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {billingReport.byCptCode.map(row => (
                            <tr key={row.cptCode} className="hover:bg-slate-50">
                              <td className="py-2.5 font-mono font-semibold text-slate-800">{row.cptCode}</td>
                              <td className="py-2.5 text-slate-600">{row.description}</td>
                              <td className="py-2.5">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${PROGRAM_BADGE_COLORS[row.program] ?? "bg-slate-100 text-slate-600"}`}>
                                  {row.program}
                                </span>
                              </td>
                              <td className="py-2.5 text-right text-slate-700 font-medium">{row.patientCount}</td>
                              <td className="py-2.5 text-right text-slate-500">{fmtDollars(row.ratePerPatient)}</td>
                              <td className="py-2.5 text-right font-bold text-green-700">{fmtDollars(row.projectedRevenue)}</td>
                              <td className="py-2.5 text-right text-slate-400">
                                {row.prevRevenue > 0 ? fmtDollars(row.prevRevenue) : "—"}
                              </td>
                              <td className="py-2.5 text-right">
                                <ChangeChip pct={row.changePct} change={row.change} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t-2 border-slate-200">
                          <tr className="font-semibold">
                            <td colSpan={5} className="pt-2.5 text-slate-700">Total</td>
                            <td className="pt-2.5 text-right text-green-700 font-bold">{fmtDollars(bs?.totalProjectedRevenue ?? 0)}</td>
                            <td className="pt-2.5 text-right text-slate-400">{bs?.prevMonthRevenue ? fmtDollars(bs.prevMonthRevenue) : "—"}</td>
                            <td className="pt-2.5 text-right">
                              <ChangeChip pct={bs?.revenueChangePct ?? null} change={bs?.revenueChange ?? 0} />
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Patient-Level Charge Detail */}
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium text-slate-700 flex items-center gap-2">
                      <Users className="w-4 h-4 text-blue-600" />
                      Patient-Level Charge Detail
                      <Badge variant="outline" className="ml-1 text-xs">{billingReport.patients.length} charges</Badge>
                    </CardTitle>
                    {billingReport.patients.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 h-7 text-xs text-slate-500"
                        onClick={() => downloadCsv(billingReport.patients, billingReport.month)}
                      >
                        <Download className="w-3 h-3" />
                        CSV
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">One row per qualifying CPT code per patient for {fmtMonthLabel(billingReport.month)}</p>
                </CardHeader>
                <CardContent>
                  {billingReport.patients.length === 0 ? (
                    <p className="text-sm text-slate-400 py-6 text-center">No qualifying charges for this month.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-96 overflow-y-auto">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-white border-b z-10">
                          <tr className="text-slate-500 text-left text-xs uppercase tracking-wide">
                            <th className="pb-2 font-medium">Patient</th>
                            <th className="pb-2 font-medium">MRN</th>
                            <th className="pb-2 font-medium">Program</th>
                            <th className="pb-2 font-medium text-right">Min Logged</th>
                            <th className="pb-2 font-medium">CPT Code</th>
                            <th className="pb-2 font-medium">Description</th>
                            <th className="pb-2 font-medium text-right">Projected Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {billingReport.patients.map((row, i) => (
                            <tr key={i} className="hover:bg-slate-50">
                              <td className="py-2">
                                <Link
                                  href={`/clinical/patients/${row.patientId}`}
                                  className="font-medium text-slate-800 hover:text-blue-600"
                                >
                                  {row.patientName}
                                </Link>
                              </td>
                              <td className="py-2 text-slate-400 font-mono text-xs">{row.mrn || "—"}</td>
                              <td className="py-2">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${PROGRAM_BADGE_COLORS[row.program] ?? "bg-slate-100 text-slate-600"}`}>
                                  {row.program}
                                </span>
                              </td>
                              <td className="py-2 text-right text-slate-600">{row.minutesLogged}</td>
                              <td className="py-2 font-mono font-semibold text-slate-800">{row.cptCode}</td>
                              <td className="py-2 text-slate-500 text-xs">{row.description}</td>
                              <td className="py-2 text-right font-semibold text-green-700">{fmtDollars(row.projectedRevenue)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Note about projected vs actual */}
              <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
                <TrendingUp className="w-4 h-4 mt-0.5 shrink-0" />
                <p>
                  <strong>Note:</strong> Figures above are projected based on time logged and CPT qualification thresholds — not actual submitted or collected amounts.
                  To compare with actual charges, pull an ERA/EOB report from AthenaOne or your billing clearinghouse and match by patient MRN and service month.
                </p>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
