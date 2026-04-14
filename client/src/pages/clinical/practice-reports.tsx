/**
 * Practice Reports Portal
 * Client-facing reporting dashboard for practice administrators and care coordinators.
 * Shows key CCM/RPM performance metrics, enrollment pipeline, revenue summary,
 * and compliance indicators — all scoped to the current practice.
 */
import { useState, useEffect } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";
import {
  TrendingUp, Users, DollarSign, Activity, Clock,
  Download, RefreshCw, AlertTriangle, CheckCircle, Target
} from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

interface RevenueSummary {
  totalBilled: number;
  totalPaid: number;
  totalAdjustments: number;
  pendingClaims: number;
  claimCount: number;
  byProgram: Array<{ programType: string; billed: number; paid: number }>;
  monthlyTrend: Array<{ month: string; billed: number; paid: number }>;
}

interface EnrollmentPipeline {
  eligible: number;
  pendingConsent: number;
  enrolled: number;
  inactive: number;
  byProgram: Array<{ programType: string; enrolled: number; pending: number }>;
}

interface RpmCompliance {
  totalRpmPatients: number;
  compliantThisMonth: number;
  nonCompliant: number;
  avgReadingsPerPatient: number;
  alertsThisMonth: number;
}

interface ClinicalOutcomes {
  avgEngagementScore: number;
  carePlanCompletionRate: number;
  screeningsCompleted: number;
  goalsAchieved: number;
}

// ── Color palette ─────────────────────────────────────────────────────────────

const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4"];

// ── Metric card component ─────────────────────────────────────────────────────

function MetricCard({
  title, value, subtitle, icon: Icon, trend, color = "blue"
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: any;
  trend?: { value: number; label: string };
  color?: string;
}) {
  const colorMap: Record<string, string> = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    amber: "bg-amber-50 text-amber-600",
    purple: "bg-purple-50 text-purple-600",
    red: "bg-red-50 text-red-600",
  };
  return (
    <Card>
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
            {trend && (
              <p className={`text-xs mt-1 font-medium ${trend.value >= 0 ? "text-green-600" : "text-red-600"}`}>
                {trend.value >= 0 ? "↑" : "↓"} {Math.abs(trend.value)}% {trend.label}
              </p>
            )}
          </div>
          <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colorMap[color] || colorMap.blue}`}>
            <Icon className="w-5 h-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function PracticeReportsPage() {
  const [period, setPeriod] = useState("current_month");
  const [revenue, setRevenue] = useState<RevenueSummary | null>(null);
  const [enrollment, setEnrollment] = useState<EnrollmentPipeline | null>(null);
  const [rpmCompliance, setRpmCompliance] = useState<RpmCompliance | null>(null);
  const [outcomes, setOutcomes] = useState<ClinicalOutcomes | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const getAuthHeader = () => {
    const token = getAdminToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const headers = getAuthHeader() as any;
      const [revRes, enrollRes, rpmRes, outRes] = await Promise.all([
        fetch(`/api/reports/revenue-summary?period=${period}`, { headers }),
        fetch(`/api/reports/enrollment-pipeline?period=${period}`, { headers }),
        fetch(`/api/reports/rpm-compliance?period=${period}`, { headers }),
        fetch(`/api/reports/clinical-outcomes?period=${period}`, { headers }),
      ]);

      if (revRes.ok) setRevenue(await revRes.json());
      if (enrollRes.ok) setEnrollment(await enrollRes.json());
      if (rpmRes.ok) setRpmCompliance(await rpmRes.json());
      if (outRes.ok) setOutcomes(await outRes.json());
      setLastUpdated(new Date());
    } catch (e) {
      console.error("Failed to load reports", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, [period]);

  const handleExport = async (reportType: string) => {
    try {
      const headers = getAuthHeader() as any;
      const res = await fetch(`/api/reports/${reportType}?period=${period}&format=csv`, { headers });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lynkhealth_${reportType}_${period}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Export failed", e);
    }
  };

  const formatCurrency = (n: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);

  const formatPct = (n: number) => `${(n || 0).toFixed(1)}%`;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold">Practice Performance Reports</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : "Loading..."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="current_month">This Month</SelectItem>
              <SelectItem value="last_month">Last Month</SelectItem>
              <SelectItem value="last_3_months">Last 3 Months</SelectItem>
              <SelectItem value="last_6_months">Last 6 Months</SelectItem>
              <SelectItem value="ytd">Year to Date</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" onClick={fetchAll} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* ── Top KPI Cards ────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Total Billed"
          value={formatCurrency(revenue?.totalBilled || 0)}
          subtitle={`${revenue?.claimCount || 0} claims`}
          icon={DollarSign}
          color="green"
        />
        <MetricCard
          title="Total Enrolled"
          value={enrollment?.enrolled || 0}
          subtitle={`${enrollment?.pendingConsent || 0} pending consent`}
          icon={Users}
          color="blue"
        />
        <MetricCard
          title="RPM Compliance"
          value={rpmCompliance ? formatPct((rpmCompliance.compliantThisMonth / Math.max(rpmCompliance.totalRpmPatients, 1)) * 100) : "—"}
          subtitle={`${rpmCompliance?.compliantThisMonth || 0} of ${rpmCompliance?.totalRpmPatients || 0} patients`}
          icon={Activity}
          color="purple"
        />
        <MetricCard
          title="Care Plan Completion"
          value={outcomes ? formatPct(outcomes.carePlanCompletionRate) : "—"}
          subtitle="Active care plans"
          icon={Target}
          color="amber"
        />
      </div>

      {/* ── Revenue & Enrollment Charts ──────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Revenue Trend */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Revenue Trend</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => handleExport("revenue-summary")} className="h-7 text-xs">
                <Download className="w-3.5 h-3.5 mr-1" />
                Export
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {revenue?.monthlyTrend && revenue.monthlyTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={revenue.monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
                  <Tooltip formatter={(v: number) => formatCurrency(v)} />
                  <Legend />
                  <Line type="monotone" dataKey="billed" stroke="#3b82f6" strokeWidth={2} dot={false} name="Billed" />
                  <Line type="monotone" dataKey="paid" stroke="#10b981" strokeWidth={2} dot={false} name="Paid" />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">
                No revenue data for this period
              </div>
            )}
          </CardContent>
        </Card>

        {/* Enrollment by Program */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Enrollment by Program</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => handleExport("enrollment-pipeline")} className="h-7 text-xs">
                <Download className="w-3.5 h-3.5 mr-1" />
                Export
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {enrollment?.byProgram && enrollment.byProgram.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={enrollment.byProgram} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="programType" type="category" tick={{ fontSize: 11 }} width={50} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="enrolled" fill="#3b82f6" name="Enrolled" radius={[0, 3, 3, 0]} />
                  <Bar dataKey="pending" fill="#f59e0b" name="Pending" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">
                No enrollment data for this period
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Revenue by Program & RPM Compliance ─────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Revenue by Program */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Revenue by Program</CardTitle>
          </CardHeader>
          <CardContent>
            {revenue?.byProgram && revenue.byProgram.length > 0 ? (
              <div className="space-y-3">
                {revenue.byProgram.map((p, i) => {
                  const pct = revenue.totalBilled > 0 ? (p.billed / revenue.totalBilled) * 100 : 0;
                  return (
                    <div key={p.programType} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{p.programType}</span>
                        <span className="text-muted-foreground">{formatCurrency(p.billed)}</span>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: COLORS[i % COLORS.length] }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>Paid: {formatCurrency(p.paid)}</span>
                        <span>{pct.toFixed(1)}% of total</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="h-[180px] flex items-center justify-center text-muted-foreground text-sm">
                No program revenue data
              </div>
            )}
          </CardContent>
        </Card>

        {/* RPM Compliance Summary */}
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">RPM Compliance</CardTitle>
              <Button variant="ghost" size="sm" onClick={() => handleExport("rpm-compliance")} className="h-7 text-xs">
                <Download className="w-3.5 h-3.5 mr-1" />
                Export
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {rpmCompliance ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-green-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-green-700">{rpmCompliance.compliantThisMonth}</p>
                    <p className="text-xs text-muted-foreground">Compliant</p>
                  </div>
                  <div className="bg-red-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-red-700">{rpmCompliance.nonCompliant}</p>
                    <p className="text-xs text-muted-foreground">Non-Compliant</p>
                  </div>
                  <div className="bg-blue-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-blue-700">{rpmCompliance.avgReadingsPerPatient?.toFixed(1) || "0"}</p>
                    <p className="text-xs text-muted-foreground">Avg Readings/Patient</p>
                  </div>
                  <div className="bg-amber-50 rounded-lg p-3 text-center">
                    <p className="text-2xl font-bold text-amber-700">{rpmCompliance.alertsThisMonth}</p>
                    <p className="text-xs text-muted-foreground">Alerts This Month</p>
                  </div>
                </div>

                {/* Compliance bar */}
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Compliance Rate</span>
                    <span className="font-medium">
                      {formatPct((rpmCompliance.compliantThisMonth / Math.max(rpmCompliance.totalRpmPatients, 1)) * 100)}
                    </span>
                  </div>
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-green-500 rounded-full transition-all"
                      style={{
                        width: `${(rpmCompliance.compliantThisMonth / Math.max(rpmCompliance.totalRpmPatients, 1)) * 100}%`
                      }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Target: ≥16 readings/month (Medicare requirement)
                  </p>
                </div>
              </div>
            ) : (
              <div className="h-[180px] flex items-center justify-center text-muted-foreground text-sm">
                No RPM data for this period
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Clinical Outcomes ────────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Clinical Outcomes Summary</CardTitle>
            <Button variant="ghost" size="sm" onClick={() => handleExport("clinical-outcomes")} className="h-7 text-xs">
              <Download className="w-3.5 h-3.5 mr-1" />
              Export
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {outcomes ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="text-center">
                <p className="text-3xl font-bold text-blue-600">{outcomes.avgEngagementScore?.toFixed(0) || "—"}</p>
                <p className="text-xs text-muted-foreground mt-1">Avg Engagement Score</p>
                <p className="text-xs text-muted-foreground">(out of 100)</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-green-600">{formatPct(outcomes.carePlanCompletionRate)}</p>
                <p className="text-xs text-muted-foreground mt-1">Care Plan Completion</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-purple-600">{outcomes.screeningsCompleted || 0}</p>
                <p className="text-xs text-muted-foreground mt-1">Screenings Completed</p>
              </div>
              <div className="text-center">
                <p className="text-3xl font-bold text-amber-600">{outcomes.goalsAchieved || 0}</p>
                <p className="text-xs text-muted-foreground mt-1">Goals Achieved</p>
              </div>
            </div>
          ) : (
            <div className="h-[100px] flex items-center justify-center text-muted-foreground text-sm">
              No outcomes data for this period
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Enrollment Pipeline ──────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Enrollment Pipeline</CardTitle>
        </CardHeader>
        <CardContent>
          {enrollment ? (
            <div className="flex items-center gap-0 overflow-x-auto">
              {[
                { label: "Eligible", count: enrollment.eligible, color: "bg-slate-100 text-slate-700", arrow: true },
                { label: "Pending Consent", count: enrollment.pendingConsent, color: "bg-amber-100 text-amber-700", arrow: true },
                { label: "Enrolled", count: enrollment.enrolled, color: "bg-green-100 text-green-700", arrow: true },
                { label: "Inactive", count: enrollment.inactive, color: "bg-red-100 text-red-700", arrow: false },
              ].map((stage, i) => (
                <div key={i} className="flex items-center">
                  <div className={`${stage.color} rounded-lg px-5 py-3 text-center min-w-[110px]`}>
                    <p className="text-2xl font-bold">{stage.count}</p>
                    <p className="text-xs font-medium mt-0.5">{stage.label}</p>
                  </div>
                  {stage.arrow && (
                    <div className="text-slate-300 text-xl px-2">→</div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="h-[80px] flex items-center justify-center text-muted-foreground text-sm">
              No enrollment data
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
