import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend, Cell, PieChart, Pie,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  TrendingUp, Users, ShieldCheck, Target, AlertTriangle,
  Clock, BarChart3, Activity, DollarSign,
} from "lucide-react";
import { Link } from "wouter";

interface RevenueProjection {
  totalActivePatients: number;
  totalBillablePatients: number;
  totalProjectedRevenue: number;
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

const PROGRAM_COLORS = ["#3b82f6", "#8b5cf6", "#f59e0b", "#10b981", "#f43f5e", "#0ea5e9"];

function MetricCard({
  icon: Icon,
  label,
  value,
  sub,
  color = "text-blue-600",
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
}) {
  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg bg-slate-100 ${color}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="text-2xl font-bold text-slate-900">{value}</p>
            {sub && <p className="text-xs text-slate-400">{sub}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function RateGauge({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-20 h-20">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="#e2e8f0" strokeWidth="3" />
          <circle
            cx="18" cy="18" r="15.9" fill="none"
            stroke={color} strokeWidth="3"
            strokeDasharray={`${value} ${100 - value}`}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-slate-900">
          {value}%
        </span>
      </div>
      <p className="text-xs text-slate-500 text-center">{label}</p>
    </div>
  );
}

export default function ClinicalAnalytics() {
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

  const fmtDollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const cptBreakdown = revenue ? Object.entries(revenue.byCode).map(([code, d]) => ({
    code,
    patients: d.count,
    revenue: d.revenue,
  })).sort((a, b) => b.revenue - a.revenue) : [];

  const programBreakdown = revenue ? Object.entries(revenue.byProgram).map(([prog, rev]) => ({
    name: prog,
    revenue: rev,
  })).sort((a, b) => b.revenue - a.revenue) : [];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-blue-600" />
          Clinical Analytics
        </h1>
        <p className="text-slate-500 text-sm mt-1">Panel composition, quality metrics, staff productivity, and care gap intelligence</p>
      </div>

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
          </CardTitle>
          <p className="text-xs text-slate-400">Estimated billable revenue based on time logged this month and CPT qualification thresholds</p>
        </CardHeader>
        <CardContent>
          {revenueLoading ? <Skeleton className="h-64 w-full" /> : !revenue ? (
            <p className="text-sm text-slate-400 py-8 text-center">Unable to load revenue data.</p>
          ) : (
            <div className="space-y-6">
              {/* Revenue KPIs */}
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

              {/* CPT Code Breakdown + Program Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* CPT Codes */}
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

                {/* By Program */}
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

              {/* Per-Patient Table */}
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
    </div>
  );
}
