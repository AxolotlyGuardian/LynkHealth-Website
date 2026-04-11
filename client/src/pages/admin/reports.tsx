import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import {
  DollarSign, TrendingUp, TrendingDown, Users, Activity, AlertTriangle,
  CheckCircle2, Clock, FileText, Target, BarChart3, Zap, ArrowUpRight,
  ArrowDownRight, Minus, RefreshCw, Download, Building2, ChevronDown,
  Mail, Copy, Check, Printer, X, Heart, Cpu
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

function reportUrl(path: string, practiceId?: number, month?: number, year?: number) {
  const params = new URLSearchParams();
  if (practiceId) params.set("practiceId", String(practiceId));
  if (month) params.set("month", String(month));
  if (year) params.set("year", String(year));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

// Generate last N months as {label, month, year} options
function buildMonthOptions(count = 24) {
  const now = new Date();
  const opts: { label: string; month: number; year: number }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    opts.push({
      label: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      month: d.getMonth() + 1,
      year: d.getFullYear(),
    });
  }
  return opts;
}

// ── Color constants matching spec ──────────────────────────────────────────────
const COLORS = {
  CCM: "#2E5C8A",
  RPM: "#006600",
  BHI: "#CC6600",
  PCM: "#7C3AED",
  APCM: "#0891B2",
  ACCESS: "#CC6600",
  other: "#6B7280",
};

function fmt$(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(cents / 100);
}

function fmtPct(n: number) { return `${n}%`; }

function StatCard({ label, value, sub, icon: Icon, trend, color }: {
  label: string; value: string; sub?: string;
  icon: React.ElementType; trend?: "up" | "down" | "neutral"; color?: string;
}) {
  return (
    <Card>
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{label}</p>
            <p className={`text-2xl font-bold mt-1 ${color ?? "text-foreground"}`}>{value}</p>
            {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
          </div>
          <div className={`rounded-lg p-2 ${color ? "bg-primary/10" : "bg-muted"}`}>
            <Icon className={`h-5 w-5 ${color ?? "text-muted-foreground"}`} />
          </div>
        </div>
        {trend && (
          <div className={`flex items-center gap-1 mt-2 text-xs ${trend === "up" ? "text-green-600" : trend === "down" ? "text-red-600" : "text-muted-foreground"}`}>
            {trend === "up" ? <ArrowUpRight className="h-3 w-3" /> : trend === "down" ? <ArrowDownRight className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function IndicatorBadge({ indicator }: { indicator: "green" | "yellow" | "red" | string }) {
  const map = { green: "bg-green-100 text-green-800", yellow: "bg-yellow-100 text-yellow-800", red: "bg-red-100 text-red-800" };
  const label = { green: "On Target", yellow: "Moderate", red: "Needs Attention" };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${map[indicator as keyof typeof map] ?? map.yellow}`}>{label[indicator as keyof typeof label] ?? indicator}</span>;
}

function LoadingCard() {
  return <Card><CardContent className="py-20 flex items-center justify-center"><RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" /></CardContent></Card>;
}

// ── Report 1: Revenue Summary ─────────────────────────────────────────────────
function RevenueSummary({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/revenue-summary", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/revenue-summary", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  const trendData = (data.trendData ?? []).map((d: any) => ({
    ...d,
    label: d.month,
    totalK: Math.round(d.total / 100),
    CCMK: Math.round((d.CCM ?? 0) / 100),
    RPMK: Math.round((d.RPM ?? 0) / 100),
    BHIK: Math.round((d.BHI ?? 0) / 100),
    otherK: Math.round((d.other ?? 0) / 100),
  }));

  const momUp = data.momChangeCents >= 0;

  return (
    <div className="space-y-6">
      {data.estimatedFromTimeLogs && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm text-blue-800 flex items-center gap-2">
          <Activity className="h-4 w-4 shrink-0" />
          Revenue estimated from care time logs. As claims are submitted and paid, actual figures will appear here.
        </div>
      )}

      {/* Headline numbers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="md:col-span-1 border-2 border-primary/20 bg-primary/5">
          <CardContent className="pt-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">Total Gross Collections</p>
            <p className="text-4xl font-black text-primary mt-2">{fmt$(data.totalRevenueCents ?? 0)}</p>
            <p className="text-xs text-muted-foreground mt-1">This month ({new Date().toLocaleString("default", { month: "long", year: "numeric" })})</p>
            <div className={`flex items-center gap-1 mt-2 text-sm font-medium ${momUp ? "text-green-600" : "text-red-600"}`}>
              {momUp ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              {fmt$(Math.abs(data.momChangeCents ?? 0))} ({Math.abs(data.momChangePct ?? 0)}%) vs last month
            </div>
          </CardContent>
        </Card>
        <StatCard label="Practice Share (Your Revenue)" value={fmt$(data.practiceShareCents ?? 0)} icon={DollarSign} color="text-green-700" />
        <StatCard label="Year-to-Date Revenue" value={fmt$(data.ytdTotalCents ?? 0)} sub={`Since Jan 1, ${new Date().getFullYear()}`} icon={TrendingUp} />
      </div>

      {/* 6-month trend chart */}
      <Card>
        <CardHeader><CardTitle className="text-sm">6-Month Revenue Trend by Program</CardTitle></CardHeader>
        <CardContent>
          {trendData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">No historical revenue data yet. Run your first sync to see trends.</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v.toLocaleString()}`} />
                <Tooltip formatter={(v: any) => [`$${Number(v).toLocaleString()}`, ""]} />
                <Legend />
                <Bar dataKey="CCMK" name="CCM" fill={COLORS.CCM} stackId="a" />
                <Bar dataKey="RPMK" name="RPM" fill={COLORS.RPM} stackId="a" />
                <Bar dataKey="BHIK" name="BHI" fill={COLORS.BHI} stackId="a" />
                <Bar dataKey="otherK" name="Other" fill={COLORS.other} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* CPT Breakdown */}
      {(data.cptBreakdown ?? []).length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-sm">Revenue by CPT Code</CardTitle></CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="pb-2 pr-4">Code</th><th className="pb-2 pr-4">Description</th>
                <th className="pb-2 pr-4 text-right">Patients</th>
                <th className="pb-2 pr-4 text-right">Billed</th>
                <th className="pb-2 pr-4 text-right">Collected</th>
                <th className="pb-2 text-right">Rate</th>
              </tr></thead>
              <tbody>{(data.cptBreakdown ?? []).map((row: any) => (
                <tr key={row.code} className="border-b last:border-0">
                  <td className="py-2 pr-4 font-mono font-medium">{row.code}</td>
                  <td className="py-2 pr-4 text-muted-foreground">{row.label}</td>
                  <td className="py-2 pr-4 text-right">{row.patientsBilled}</td>
                  <td className="py-2 pr-4 text-right">{fmt$(row.totalBilled)}</td>
                  <td className="py-2 pr-4 text-right">{fmt$(row.totalCollected)}</td>
                  <td className="py-2 text-right">
                    <span className={`font-medium ${row.collectionRate >= 80 ? "text-green-600" : row.collectionRate >= 60 ? "text-yellow-600" : "text-red-600"}`}>{row.collectionRate}%</span>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Opportunity + Denials */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-dashed border-2">
          <CardContent className="pt-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Upcoming Revenue Opportunity</p>
            <p className="text-2xl font-bold text-yellow-600 mt-2">{fmt$(data.upcomingOpportunityCents ?? 0)}<span className="text-sm font-normal text-muted-foreground">/month potential</span></p>
            <p className="text-sm text-muted-foreground mt-2">You have <strong>{data.eligiblePatientsCount ?? 0}</strong> patients eligible for enrollment who are not yet active. Enrolling them could add {fmt$(data.upcomingOpportunityCents ?? 0)} monthly.</p>
          </CardContent>
        </Card>
        {data.denials && (
          <Card>
            <CardContent className="pt-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Denials & Recovery</p>
              <p className="text-2xl font-bold mt-2">{data.denials.count} <span className="text-sm font-normal text-muted-foreground">denied claims</span></p>
              <p className="text-sm text-muted-foreground mt-2">Denial rate: <strong className={data.denials.rate > 10 ? "text-red-600" : "text-green-600"}>{data.denials.rate}%</strong></p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

// ── Report 2: Enrollment Pipeline ────────────────────────────────────────────
function EnrollmentPipeline({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/enrollment-pipeline", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/enrollment-pipeline", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  const programs = Object.entries(data.byProgram ?? {}).filter(([, v]: any) => v.active > 0 || v.eligible > 0 || v.pendingConsent > 0);
  const funnel = data.funnel ?? {};

  const funnelData = [
    { stage: "Eligible", count: funnel.eligible, fill: "#93C5FD" },
    { stage: "Consent\nInitiated", count: funnel.consentInitiated, fill: "#60A5FA" },
    { stage: "Consent\nSigned", count: funnel.consentSigned, fill: "#3B82F6" },
    { stage: "Active", count: funnel.active, fill: "#1D4ED8" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Active Patients" value={String(data.totalActivePatients ?? 0)} icon={Users} color="text-primary" />
        <StatCard label="Eligible Not Enrolled" value={String(data.totalEligibleNotEnrolled ?? 0)} icon={Users} />
        <StatCard label="Conversion Rate" value={fmtPct(funnel.conversionRate ?? 0)} icon={Target} color={funnel.conversionRate >= 70 ? "text-green-600" : "text-yellow-600"} />
        <StatCard label="Revenue Gap Opportunity" value={fmt$(data.revenueOpportunityCents ?? 0)} sub="per month" icon={DollarSign} color="text-yellow-600" />
      </div>

      {/* Enrollment by program table */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Enrollment by Program</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {programs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No enrollment data yet. Sync patients from ThoroughCare to populate this report.</p>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="pb-2 pr-4">Program</th>
                <th className="pb-2 pr-4 text-right">Active</th>
                <th className="pb-2 pr-4 text-right">Pending Consent</th>
                <th className="pb-2 pr-4 text-right">Eligible</th>
                <th className="pb-2 pr-4 text-right">Disenrolled</th>
                <th className="pb-2 text-right">Net Change</th>
              </tr></thead>
              <tbody>{programs.map(([prog, v]: any) => (
                <tr key={prog} className="border-b last:border-0">
                  <td className="py-2 pr-4">
                    <Badge style={{ backgroundColor: COLORS[prog as keyof typeof COLORS] ?? COLORS.other, color: "white" }}>{prog}</Badge>
                  </td>
                  <td className="py-2 pr-4 text-right font-semibold">{v.active}</td>
                  <td className="py-2 pr-4 text-right text-yellow-600">{v.pendingConsent}</td>
                  <td className="py-2 pr-4 text-right text-muted-foreground">{v.eligible}</td>
                  <td className="py-2 pr-4 text-right text-red-500">{v.disenrolledThisMonth}</td>
                  <td className="py-2 text-right">
                    <span className={v.netChange >= 0 ? "text-green-600" : "text-red-600"}>
                      {v.netChange >= 0 ? "+" : ""}{v.netChange}
                    </span>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Enrollment funnel */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Enrollment Funnel</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-3">
            {funnelData.map((stage, i) => (
              <div key={stage.stage} className="flex items-center gap-3">
                <div className="w-28 text-xs text-right text-muted-foreground">{stage.stage.replace("\n", " ")}</div>
                <div className="flex-1 bg-muted rounded-full h-7 relative overflow-hidden">
                  <div
                    className="h-full rounded-full flex items-center justify-end pr-3 text-xs text-white font-medium transition-all duration-500"
                    style={{ width: `${funnelData[0].count ? Math.max(10, Math.round((stage.count / funnelData[0].count) * 100)) : 0}%`, backgroundColor: stage.fill }}
                  >
                    {stage.count}
                  </div>
                </div>
                {i < funnelData.length - 1 && funnelData[0].count > 0 && (
                  <div className="w-16 text-xs text-muted-foreground">{Math.round((funnelData[i + 1].count / Math.max(1, stage.count)) * 100)}% →</div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Report 3: RPM Device Compliance ──────────────────────────────────────────
function RpmCompliance({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/rpm-compliance", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/rpm-compliance", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  const patients = data.patients ?? [];
  const atRiskPatients = patients.filter((p: any) => p.status !== "on_track");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="On Track (16+ days proj.)" value={String(data.onTrackCount ?? 0)} icon={CheckCircle2} color="text-green-600" />
        <StatCard label="At Risk (10–15 days)" value={String(data.atRiskCount ?? 0)} icon={AlertTriangle} color="text-yellow-600" />
        <StatCard label="Non-Compliant (<10 days)" value={String(data.nonCompliantCount ?? 0)} icon={AlertTriangle} color="text-red-600" />
        <StatCard label="Revenue At Risk" value={fmt$(data.totalRevenuAtRiskCents ?? 0)} sub="this month" icon={DollarSign} color="text-red-600" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Billing Month Progress</CardTitle>
          <CardDescription className="text-xs">{data.daysElapsed} of {data.daysInMonth} days elapsed — {data.daysRemaining} days remaining. Need {data.billingThreshold} transmission days to bill 99454.</CardDescription>
        </CardHeader>
        <CardContent>
          <Progress value={Math.round((data.daysElapsed / data.daysInMonth) * 100)} className="h-3" />
        </CardContent>
      </Card>

      {atRiskPatients.length > 0 && (
        <Card className="border-red-200">
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2 text-red-700"><AlertTriangle className="h-4 w-4" /> Action Required — Outreach These Patients Now</CardTitle>
            <CardDescription className="text-xs">These patients need to transmit device data in the next {data.daysRemaining} days to preserve billing eligibility.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-left text-xs text-muted-foreground">
                <th className="pb-2 pr-4">Patient</th>
                <th className="pb-2 pr-4 text-center">Days Transmitted</th>
                <th className="pb-2 pr-4 text-center">Projected</th>
                <th className="pb-2 pr-4 text-center">Status</th>
                <th className="pb-2 text-right">Revenue at Risk</th>
              </tr></thead>
              <tbody>{atRiskPatients.map((p: any) => (
                <tr key={p.patientId} className="border-b last:border-0">
                  <td className="py-2 pr-4 font-medium">{p.patientName}</td>
                  <td className="py-2 pr-4 text-center">{p.daysTransmitted}/{data.daysInMonth}</td>
                  <td className="py-2 pr-4 text-center">{p.projectedDays} projected</td>
                  <td className="py-2 pr-4 text-center">
                    <Badge variant={p.status === "non_compliant" ? "destructive" : "outline"} className={p.status === "at_risk" ? "border-yellow-400 text-yellow-700" : ""}>
                      {p.status === "at_risk" ? "At Risk" : "Non-Compliant"}
                    </Badge>
                  </td>
                  <td className="py-2 text-right text-red-600 font-medium">{fmt$(p.revenueAtRisk)}</td>
                </tr>
              ))}</tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {patients.length === 0 && (
        <Card><CardContent className="py-16 flex flex-col items-center gap-2 text-center">
          <Activity className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">No RPM patients enrolled yet</p>
          <p className="text-sm text-muted-foreground">Patients enrolled in RPM will appear here with their transmission compliance status.</p>
        </CardContent></Card>
      )}
    </div>
  );
}

// ── Report 4: Clinical Outcomes ───────────────────────────────────────────────
function ClinicalOutcomes({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/clinical-outcomes", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/clinical-outcomes", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Active Patients" value={String(data.totalActivePatients)} icon={Users} />
        <StatCard label="Avg Risk Score" value={String(data.riskProfile?.avgRiskScore ?? "—")} sub="out of 10" icon={Activity} color={data.riskProfile?.avgRiskScore > 7 ? "text-red-600" : data.riskProfile?.avgRiskScore > 4 ? "text-yellow-600" : "text-green-600"} />
        <StatCard label="High Risk Patients" value={String(data.riskProfile?.highRiskCount ?? 0)} sub={`${data.riskProfile?.highRiskPct ?? 0}% of panel`} icon={AlertTriangle} color="text-red-600" />
        <StatCard label="Goal Attainment" value={fmtPct(data.goalAttainment?.pct ?? 0)} sub={`${data.goalAttainment?.met ?? 0} of ${data.goalAttainment?.total ?? 0} goals met`} icon={Target} color="text-green-600" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">Hypertension Control</CardTitle><CardDescription className="text-xs">Target: BP &lt; 140/90 mmHg</CardDescription></CardHeader>
          <CardContent>
            {data.hypertension.patientsWithBpData === 0 ? (
              <p className="text-sm text-muted-foreground">No blood pressure readings recorded yet.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-bold">{data.hypertension.pct !== null ? fmtPct(data.hypertension.pct) : "—"}</span>
                  {data.hypertension.indicator && <IndicatorBadge indicator={data.hypertension.indicator} />}
                </div>
                <Progress value={data.hypertension.pct ?? 0} className="h-2" />
                <p className="text-xs text-muted-foreground">{data.hypertension.meetingTarget} of {data.hypertension.patientsWithBpData} patients with BP data meeting target</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">Care Plan Goal Attainment</CardTitle><CardDescription className="text-xs">Percentage of active care goals marked "Met"</CardDescription></CardHeader>
          <CardContent>
            {data.goalAttainment.total === 0 ? (
              <p className="text-sm text-muted-foreground">No care plan goals recorded yet.</p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-bold">{fmtPct(data.goalAttainment.pct)}</span>
                  <IndicatorBadge indicator={data.goalAttainment.indicator} />
                </div>
                <Progress value={data.goalAttainment.pct} className="h-2" />
                <p className="text-xs text-muted-foreground">{data.goalAttainment.met} of {data.goalAttainment.total} goals achieved</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">Diabetes Management</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{data.diabetes.patientsWithDiabetes}</p>
            <p className="text-sm text-muted-foreground mt-1">patients with active diabetes diagnosis managed under CCM/RPM</p>
            <IndicatorBadge indicator={data.diabetes.indicator} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">Risk Distribution</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-2">
              {[
                { label: "High Risk", count: data.riskProfile?.highRiskCount ?? 0, pct: data.riskProfile?.highRiskPct ?? 0, color: "bg-red-500" },
              ].map(r => (
                <div key={r.label} className="flex items-center gap-3">
                  <span className="text-xs w-20 text-right text-muted-foreground">{r.label}</span>
                  <div className="flex-1 bg-muted rounded-full h-3 overflow-hidden">
                    <div className={`h-full ${r.color}`} style={{ width: `${r.pct}%` }} />
                  </div>
                  <span className="text-xs w-8">{r.pct}%</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ── Report 5: Care Plan & Compliance ─────────────────────────────────────────
function CarePlanCompliance({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/care-plan-compliance", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/care-plan-compliance", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  const cp = data.carePlans ?? {};
  const tc = data.touchpointCompliance ?? {};
  const lc = data.lastContactAnalysis ?? {};

  return (
    <div className="space-y-6">
      {/* Care plan status */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Active Care Plans" value={String(cp.active ?? 0)} icon={FileText} />
        <StatCard label="Due for Renewal" value={String(cp.dueSoon ?? 0)} sub="within 30 days" icon={Clock} color={cp.dueSoon > 0 ? "text-yellow-600" : undefined} />
        <StatCard label="Overdue" value={String(cp.overdue ?? 0)} icon={AlertTriangle} color={cp.overdue > 0 ? "text-red-600" : undefined} />
        <StatCard label="Needs Signature" value={String(cp.needsSignature ?? 0)} icon={FileText} color={cp.needsSignature > 0 ? "text-yellow-600" : undefined} />
      </div>

      {/* Touchpoint compliance */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Monthly Touchpoint Compliance</CardTitle>
          <CardDescription className="text-xs">{tc.daysRemainingInMonth} days remaining this billing month</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-6 text-center">
            <div>
              <p className="text-3xl font-bold text-green-600">{tc.above20Min ?? 0}</p>
              <p className="text-xs text-muted-foreground mt-1">Patients at 20+ min<br /><span className="text-green-700 font-medium">(Billable 99490)</span></p>
            </div>
            <div>
              <p className="text-3xl font-bold text-blue-600">{tc.above40Min ?? 0}</p>
              <p className="text-xs text-muted-foreground mt-1">Patients at 40+ min<br /><span className="text-blue-700 font-medium">(Billable 99490+99439)</span></p>
            </div>
            <div>
              <p className={`text-3xl font-bold ${tc.below10Min > 0 ? "text-red-600" : "text-green-600"}`}>{tc.below10Min ?? 0}</p>
              <p className="text-xs text-muted-foreground mt-1">Patients under 10 min<br /><span className="text-red-600 font-medium">(At risk — needs outreach)</span></p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* At-risk patients */}
      {(data.atRiskPatients ?? []).length > 0 && (
        <Card className="border-yellow-200">
          <CardHeader>
            <CardTitle className="text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-yellow-600" /> Patients Needing Outreach This Month</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-xs text-muted-foreground">
                <th className="pb-2 pr-4 text-left">Patient</th>
                <th className="pb-2 pr-4 text-right">Minutes Logged</th>
                <th className="pb-2 text-right">Minutes Needed</th>
              </tr></thead>
              <tbody>{(data.atRiskPatients ?? []).slice(0, 15).map((p: any) => (
                <tr key={p.patientId} className="border-b last:border-0">
                  <td className="py-2 pr-4 font-medium">{p.name || `Patient ${p.patientId}`}</td>
                  <td className="py-2 pr-4 text-right">{p.minutesLogged} min</td>
                  <td className="py-2 text-right text-yellow-600 font-medium">{p.minutesNeeded} min to go</td>
                </tr>
              ))}</tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Last contact tracker */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Patients by Days Since Last Contact</CardTitle>
          <CardDescription className="text-xs">
            <span className="text-yellow-600 font-medium">{lc.over30DaysCount ?? 0}</span> patients without contact in 30+ days ·
            <span className="text-red-600 font-medium ml-1">{lc.over60DaysCount ?? 0}</span> over 60 days (urgent)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(lc.longestNoContact ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No contact history data yet.</p>
          ) : (
            <table className="w-full text-sm">
              <thead><tr className="border-b text-xs text-muted-foreground">
                <th className="pb-2 text-left">Patient</th>
                <th className="pb-2 text-right">Last Contact</th>
                <th className="pb-2 text-right">Days Ago</th>
              </tr></thead>
              <tbody>{(lc.longestNoContact ?? []).map((p: any) => (
                <tr key={p.patientId} className="border-b last:border-0">
                  <td className="py-2 font-medium">{p.name || `Patient ${p.patientId}`}</td>
                  <td className="py-2 text-right text-muted-foreground text-xs">{p.lastContact ? new Date(p.lastContact).toLocaleDateString() : "Never"}</td>
                  <td className="py-2 text-right">
                    <span className={p.days > 60 ? "text-red-600 font-bold" : p.days > 30 ? "text-yellow-600 font-medium" : "text-green-600"}>
                      {p.days > 900 ? "Never" : `${p.days}d`}
                    </span>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Report 6: Cumulative Value ────────────────────────────────────────────────
function CumulativeValue({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/cumulative-value", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/cumulative-value", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  const yearlyData = (data.yearlyTrend ?? []).map((y: any) => ({
    year: String(y.year),
    revenue: Math.round(y.revenueCents / 100),
  }));

  const byProgram = Object.entries(data.revenueByProgram ?? {}).map(([prog, cents]: any) => ({
    name: prog,
    value: Math.round(cents / 100),
    fill: COLORS[prog as keyof typeof COLORS] ?? COLORS.other,
  })).filter(d => d.value > 0);

  return (
    <div className="space-y-6">
      {/* Headline partnership metrics */}
      <Card className="bg-gradient-to-br from-primary/10 to-transparent border-primary/20">
        <CardContent className="pt-6 pb-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary mb-4">Your Lynk Partnership — All-Time Value</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className="text-3xl font-black text-primary">{fmt$(data.totalRevenueCents ?? 0)}</p>
              <p className="text-xs text-muted-foreground mt-1">Total Revenue Generated</p>
            </div>
            <div>
              <p className="text-3xl font-black">{(data.totalPatientsEnrolled ?? 0).toLocaleString()}</p>
              <p className="text-xs text-muted-foreground mt-1">Patients Enrolled & Managed</p>
            </div>
            <div>
              <p className="text-3xl font-black">{(data.totalCareHours ?? 0).toLocaleString()}</p>
              <p className="text-xs text-muted-foreground mt-1">Hours of Care Delivered</p>
            </div>
            <div>
              <p className="text-3xl font-black">{(data.totalClaims ?? 0).toLocaleString()}</p>
              <p className="text-xs text-muted-foreground mt-1">Claims Submitted</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Year-over-year trend */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Revenue by Year</CardTitle></CardHeader>
          <CardContent>
            {yearlyData.length === 0 ? (
              <p className="text-sm text-muted-foreground">No multi-year data yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={yearlyData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${v.toLocaleString()}`} />
                  <Tooltip formatter={(v: any) => [`$${Number(v).toLocaleString()}`, "Revenue"]} />
                  <Bar dataKey="revenue" fill={COLORS.CCM} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Revenue by program pie */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Revenue by Program (All Time)</CardTitle></CardHeader>
          <CardContent>
            {byProgram.length === 0 ? (
              <p className="text-sm text-muted-foreground">No program revenue data yet.</p>
            ) : (
              <div className="flex items-center gap-4">
                <ResponsiveContainer width={160} height={160}>
                  <PieChart>
                    <Pie data={byProgram} dataKey="value" cx="50%" cy="50%" outerRadius={70}>
                      {byProgram.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                    </Pie>
                    <Tooltip formatter={(v: any) => [`$${Number(v).toLocaleString()}`, ""]} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1.5">
                  {byProgram.map(p => (
                    <div key={p.name} className="flex items-center gap-2 text-xs">
                      <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.fill }} />
                      <span className="font-medium">{p.name}</span>
                      <span className="text-muted-foreground">${p.value.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ROI Card */}
      <Card className="border-green-200 bg-green-50">
        <CardContent className="pt-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-green-700">Return on Investment</p>
          <p className="text-2xl font-bold text-green-700 mt-2">{data.roi}</p>
          <p className="text-sm text-green-800 mt-2">Since Lynk operates on a revenue-share model with no out-of-pocket cost to your practice, every dollar of Medicare reimbursement is pure upside. Your practice receives {fmt$(data.ytdRevenueCents ?? 0)} this year that would not exist without Lynk's care coordination.</p>
        </CardContent>
      </Card>
    </div>
  );
}

// ── Report 7: ACCESS Performance ─────────────────────────────────────────────
function AccessPerformance({ practiceId, month, year }: { practiceId?: number; month?: number; year?: number }) {
  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/access-performance", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/access-performance", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
  });
  if (isLoading) return <LoadingCard />;
  if (!data) return null;

  if (data.isPreLaunch || data.totalEnrolled === 0) {
    return (
      <Card>
        <CardContent className="py-20 flex flex-col items-center gap-4 text-center">
          <Zap className="h-12 w-12 text-orange-400" />
          <div>
            <p className="text-xl font-bold">ACCESS Model — Launching July 2026</p>
            <p className="text-muted-foreground mt-2 max-w-lg">The CMS ACCESS Model is Lynk's third service line, offering an additional revenue stream for eligible practices. Once your practice launches ACCESS, this dashboard will track outcome attainment rates, withhold recovery, and co-management payments in real time.</p>
          </div>
          <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4 w-full max-w-2xl text-left">
            {["eCKM — Enhanced Kidney Care Management", "CKM — Kidney Care Management", "MSK — Musculoskeletal", "BH — Behavioral Health"].map(track => (
              <Card key={track} className="border-orange-200">
                <CardContent className="pt-3 pb-3">
                  <p className="text-xs font-semibold text-orange-700">{track.split("—")[0].trim()}</p>
                  <p className="text-xs text-muted-foreground">{track.split("—")[1].trim()}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const byTrack = data.byTrack ?? [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total ACCESS Patients" value={String(data.totalEnrolled)} icon={Users} />
        <StatCard label="Overall OAR" value={fmtPct(data.overallOar)} sub="OAP threshold: 50%" icon={Target} color={data.overallOar >= 50 ? "text-green-600" : "text-red-600"} />
        <StatCard label="Substitute Spend Rate" value={fmtPct(data.overallSsr)} sub="Target: ≥ 90%" icon={CheckCircle2} color={data.overallSsr >= 90 ? "text-green-600" : "text-yellow-600"} />
        <StatCard label="Projected Withhold Recovery" value={fmt$(data.projectedWithholdRecoveryCents)} icon={DollarSign} color="text-green-600" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {byTrack.map((track: any) => (
          <Card key={track.track}>
            <CardHeader>
              <CardTitle className="text-sm">{track.track} Track</CardTitle>
              <CardDescription className="text-xs">{track.enrolled} patients enrolled</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Outcome Attainment Rate</span>
                  <span className={`font-bold ${track.oar >= 50 ? "text-green-600" : "text-red-600"}`}>{track.oar}%</span>
                </div>
                <Progress value={track.oar} className="h-2" />
                <p className="text-xs text-muted-foreground mt-0.5">Threshold for payment: 50%</p>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span>Substitute Spend Rate</span>
                  <span className={`font-bold ${track.ssr >= 90 ? "text-green-600" : "text-yellow-600"}`}>{track.ssr}%</span>
                </div>
                <Progress value={track.ssr} className="h-2" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

const MONTH_OPTIONS = buildMonthOptions(24);

// ── PDF Generation ────────────────────────────────────────────────────────────

function generateExecutivePDF(snap: any, practiceName: string, periodLabel: string) {
  const fmtMin = (m: number) => m >= 60 ? `${Math.floor(m/60)}h ${m%60}m` : `${m}m`;
  const fmtDollar = (c: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c / 100);

  const unenrollReasons = Object.entries(snap.enrollment?.unenrollReasons ?? {})
    .map(([r, n]) => `<span class="tag">${r} (${n})</span>`).join(" ") || "<span class='dim'>None this period</span>";

  const rpmSection = snap.rpm?.isActive ? `
    <div class="section">
      <div class="section-header">
        <div class="section-dot rpm-dot"></div>
        <h2>Remote Patient Monitoring</h2>
      </div>
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-val">${snap.rpm.devicesDeployed}</div><div class="kpi-label">Devices Deployed</div></div>
        <div class="kpi"><div class="kpi-val">${snap.rpm.devicesTransmitting}</div><div class="kpi-label">Patients Transmitting</div></div>
        <div class="kpi"><div class="kpi-val">${snap.rpm.transmissionRate}%</div><div class="kpi-label">Transmission Rate</div></div>
        <div class="kpi"><div class="kpi-val">${snap.rpm.alertVolume}</div><div class="kpi-label">Alerts Generated</div></div>
      </div>
    </div>` : "";

  const npBadge = snap.npMultiplier === 0.85
    ? `<span class="np-badge">NP Practice — 85% Medicare Rate Applied</span>` : "";
  const estimatedBadge = snap.estimatedFromTimeLogs
    ? `<span class="est-badge">Revenue estimated from care time logs</span>` : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Lynk Health — Executive Program Snapshot — ${periodLabel}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a2035; background: #fff; font-size: 13px; line-height: 1.5; }
  @page { size: letter portrait; margin: 14mm 16mm; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }

  /* Header */
  .header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 18px; border-bottom: 2.5px solid #1a3560; margin-bottom: 24px; }
  .header-logo { display: flex; align-items: center; gap: 10px; }
  .logo-mark { width: 36px; height: 36px; background: #1a3560; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
  .logo-mark span { color: #f0b429; font-size: 18px; font-weight: 900; }
  .logo-text { font-size: 18px; font-weight: 800; color: #1a3560; letter-spacing: -0.3px; }
  .logo-sub { font-size: 10px; color: #6b7280; letter-spacing: 0.5px; text-transform: uppercase; }
  .header-meta { text-align: right; }
  .header-practice { font-size: 15px; font-weight: 700; color: #1a3560; }
  .header-period { font-size: 11px; color: #6b7280; margin-top: 2px; }
  .header-generated { font-size: 10px; color: #9ca3af; margin-top: 1px; }

  /* Badges */
  .np-badge { display: inline-block; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; border-radius: 4px; font-size: 10px; padding: 2px 6px; margin-right: 6px; font-weight: 600; }
  .est-badge { display: inline-block; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 4px; font-size: 10px; padding: 2px 6px; font-weight: 600; }
  .badge-row { margin-bottom: 16px; }

  /* Section */
  .section { margin-bottom: 24px; page-break-inside: avoid; }
  .section-header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
  .section-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  .enroll-dot { background: #1d4ed8; }
  .clinical-dot { background: #0891b2; }
  .revenue-dot { background: #15803d; }
  .health-dot { background: #7c3aed; }
  .rpm-dot { background: #d97706; }
  .section h2 { font-size: 13px; font-weight: 700; color: #1a2035; text-transform: uppercase; letter-spacing: 0.6px; }

  /* KPI grid */
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; }
  .kpi-val { font-size: 22px; font-weight: 800; color: #1a3560; line-height: 1.1; }
  .kpi-label { font-size: 10px; color: #64748b; margin-top: 3px; text-transform: uppercase; letter-spacing: 0.4px; }
  .kpi-sub { font-size: 10px; color: #94a3b8; margin-top: 2px; }

  /* Accent KPIs */
  .kpi-blue { border-left: 3px solid #1d4ed8; }
  .kpi-green { border-left: 3px solid #15803d; }
  .kpi-cyan { border-left: 3px solid #0891b2; }
  .kpi-purple { border-left: 3px solid #7c3aed; }
  .kpi-amber { border-left: 3px solid #d97706; }
  .kpi-red { border-left: 3px solid #dc2626; }

  /* Tags and misc */
  .tag { display: inline-block; background: #f1f5f9; color: #475569; border-radius: 4px; padding: 1px 6px; font-size: 10px; margin-right: 4px; margin-top: 2px; }
  .dim { color: #94a3b8; font-size: 10px; }
  .unenroll-row { margin-top: 8px; }
  .unenroll-label { font-size: 10px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 4px; }

  /* Footer */
  .footer { border-top: 1px solid #e2e8f0; padding-top: 12px; margin-top: 8px; display: flex; justify-content: space-between; align-items: center; }
  .footer-left { font-size: 10px; color: #9ca3af; }
  .footer-right { font-size: 10px; color: #9ca3af; text-align: right; }
  .footer-brand { font-weight: 700; color: #1a3560; }
  .divider { height: 1px; background: #f1f5f9; margin: 16px 0; }
</style>
</head>
<body>

<!-- HEADER -->
<div class="header">
  <div class="header-logo">
    <div class="logo-mark"><span>L</span></div>
    <div>
      <div class="logo-text">Lynk Health</div>
      <div class="logo-sub">Care Coordination Platform</div>
    </div>
  </div>
  <div class="header-meta">
    <div class="header-practice">${practiceName}</div>
    <div class="header-period">Program Snapshot — ${periodLabel}</div>
    <div class="header-generated">Generated ${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</div>
  </div>
</div>

${npBadge || estimatedBadge ? `<div class="badge-row">${npBadge}${estimatedBadge}</div>` : ""}

<!-- ENROLLMENT -->
<div class="section">
  <div class="section-header">
    <div class="section-dot enroll-dot"></div>
    <h2>Enrollment</h2>
  </div>
  <div class="kpi-grid">
    <div class="kpi kpi-blue">
      <div class="kpi-val">${snap.enrollment?.totalEnrolled ?? 0}</div>
      <div class="kpi-label">Total Enrolled</div>
    </div>
    <div class="kpi kpi-blue">
      <div class="kpi-val">+${snap.enrollment?.newEnrollmentsCount ?? 0}</div>
      <div class="kpi-label">New This Period</div>
    </div>
    <div class="kpi kpi-red">
      <div class="kpi-val">${snap.enrollment?.unenrollmentsCount ?? 0}</div>
      <div class="kpi-label">Unenrolled</div>
    </div>
    <div class="kpi">
      <div class="kpi-val">${(snap.enrollment?.totalEnrolled ?? 0) - (snap.enrollment?.unenrollmentsCount ?? 0) + (snap.enrollment?.newEnrollmentsCount ?? 0)}</div>
      <div class="kpi-label">Net Panel Change</div>
    </div>
  </div>
  ${snap.enrollment?.unenrollmentsCount > 0 ? `
  <div class="unenroll-row">
    <div class="unenroll-label">Unenrollment Reasons</div>
    ${unenrollReasons}
  </div>` : ""}
</div>

<div class="divider"></div>

<!-- CLINICAL ACTIVITY -->
<div class="section">
  <div class="section-header">
    <div class="section-dot clinical-dot"></div>
    <h2>Clinical Activity</h2>
  </div>
  <div class="kpi-grid">
    <div class="kpi kpi-cyan">
      <div class="kpi-val">${fmtMin(snap.clinicalActivity?.totalMinutes ?? 0)}</div>
      <div class="kpi-label">Total Care Minutes</div>
    </div>
    <div class="kpi kpi-cyan">
      <div class="kpi-val">${fmtMin(snap.clinicalActivity?.avgMinutesPerPatient ?? 0)}</div>
      <div class="kpi-label">Avg Minutes / Patient</div>
    </div>
    <div class="kpi kpi-cyan">
      <div class="kpi-val">${snap.clinicalActivity?.billablePatients20 ?? 0}</div>
      <div class="kpi-label">Patients at 20+ Min</div>
      <div class="kpi-sub">(Billable 99490)</div>
    </div>
    <div class="kpi">
      <div class="kpi-val">${snap.clinicalActivity?.billableRate ?? 0}%</div>
      <div class="kpi-label">Billable Rate</div>
    </div>
  </div>
</div>

<div class="divider"></div>

<!-- REVENUE -->
<div class="section">
  <div class="section-header">
    <div class="section-dot revenue-dot"></div>
    <h2>Revenue Impact</h2>
  </div>
  <div class="kpi-grid">
    <div class="kpi kpi-green">
      <div class="kpi-val">${fmtDollar(snap.revenue?.totalRevenueCents ?? 0)}</div>
      <div class="kpi-label">Est. Collections</div>
    </div>
    <div class="kpi kpi-green">
      <div class="kpi-val">${fmtDollar(snap.revenue?.revenuePerPatient ?? 0)}</div>
      <div class="kpi-label">Revenue / Enrolled Patient</div>
    </div>
    <div class="kpi">
      <div class="kpi-val">${fmtDollar((snap.clinicalActivity?.billablePatients20 ?? 0) * Math.round(6200 * (snap.npMultiplier ?? 1)))}</div>
      <div class="kpi-label">Projected (Billable Pts)</div>
    </div>
    <div class="kpi">
      <div class="kpi-val">${snap.npMultiplier === 0.85 ? "85%" : "100%"}</div>
      <div class="kpi-label">Medicare Rate (${snap.billingProviderType ?? "MD"})</div>
    </div>
  </div>
</div>

<div class="divider"></div>

<!-- PROGRAM HEALTH -->
<div class="section">
  <div class="section-header">
    <div class="section-dot health-dot"></div>
    <h2>Program Health</h2>
  </div>
  <div class="kpi-grid">
    <div class="kpi kpi-purple">
      <div class="kpi-val">${snap.programHealth?.completedCarePlans ?? 0}</div>
      <div class="kpi-label">Active Care Plans</div>
    </div>
    <div class="kpi ${(snap.programHealth?.overdueForContact ?? 0) > 0 ? "kpi-red" : "kpi-purple"}">
      <div class="kpi-val">${snap.programHealth?.overdueForContact ?? 0}</div>
      <div class="kpi-label">Overdue for Contact</div>
    </div>
    <div class="kpi ${(snap.programHealth?.highRiskCount ?? 0) > 0 ? "kpi-red" : "kpi-purple"}">
      <div class="kpi-val">${snap.programHealth?.highRiskCount ?? 0}</div>
      <div class="kpi-label">High-Risk Flags</div>
    </div>
    <div class="kpi">
      <div class="kpi-val">${snap.enrollment?.totalEnrolled > 0 ? Math.round(((snap.programHealth?.completedCarePlans ?? 0) / snap.enrollment.totalEnrolled) * 100) : 0}%</div>
      <div class="kpi-label">Care Plan Coverage</div>
    </div>
  </div>
</div>

${rpmSection}

<!-- FOOTER -->
<div class="footer">
  <div class="footer-left"><span class="footer-brand">Lynk Health</span> · Confidential — For practice use only</div>
  <div class="footer-right">Questions? Contact your Lynk Care Team · lynkhealth.com</div>
</div>

</body>
</html>`;

  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) { alert("Please allow pop-ups to generate the PDF."); return; }
  win.document.write(html);
  win.document.close();
  setTimeout(() => { win.focus(); win.print(); }, 600);
}

// ── Email Template ─────────────────────────────────────────────────────────────

function buildEmailTemplate(snap: any, practiceName: string, periodLabel: string) {
  const fmtDollar = (c: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(c / 100);
  const enrolled = snap.enrollment?.totalEnrolled ?? 0;
  const newEnrolled = snap.enrollment?.newEnrollmentsCount ?? 0;
  const billable = snap.clinicalActivity?.billablePatients20 ?? 0;
  const revenue = snap.revenue?.totalRevenueCents ?? 0;
  const overdue = snap.programHealth?.overdueForContact ?? 0;

  return `Subject: ${periodLabel} Program Performance Summary — ${practiceName}

Dear [Provider/Administrator Name],

I hope this message finds you well. Please find attached your Lynk Health program performance snapshot for ${periodLabel}.

Here are the highlights for this period:

ENROLLMENT
• Total enrolled patients: ${enrolled}
• New enrollments this period: ${newEnrolled}
• Patients unenrolled: ${snap.enrollment?.unenrollmentsCount ?? 0}

CLINICAL ACTIVITY
• Total care management minutes logged: ${snap.clinicalActivity?.totalMinutes ?? 0} min
• Average minutes per enrolled patient: ${snap.clinicalActivity?.avgMinutesPerPatient ?? 0} min
• Patients reaching billable threshold (20+ min): ${billable}

REVENUE IMPACT
• Estimated practice collections this period: ${fmtDollar(revenue)}
• Revenue per enrolled patient: ${fmtDollar(snap.revenue?.revenuePerPatient ?? 0)}

PROGRAM HEALTH
• Patients with active care plans: ${snap.programHealth?.completedCarePlans ?? 0}
• Patients overdue for contact this month: ${overdue}${overdue > 0 ? " ⚠️ — outreach recommended" : ""}
• High-risk flags: ${snap.programHealth?.highRiskCount ?? 0}
${snap.rpm?.isActive ? `
REMOTE PATIENT MONITORING
• Devices deployed: ${snap.rpm.devicesDeployed}
• Patients actively transmitting: ${snap.rpm.devicesTransmitting} (${snap.rpm.transmissionRate}% compliance)
• Alerts generated this period: ${snap.rpm.alertVolume}
` : ""}
The full snapshot report is attached as a PDF for your records.

If you have any questions or would like to schedule a review call, please don't hesitate to reach out. We're here to support your practice and your patients.

With appreciation,

[Your Name]
Care Coordinator | Lynk Health
[Phone Number] | [Email]
lynkhealth.com`;
}

// ── Executive PDF Modal ────────────────────────────────────────────────────────

function ExecutivePDFModal({
  open, onClose, practiceId, month, year, practiceName,
}: {
  open: boolean; onClose: () => void;
  practiceId?: number; month?: number; year?: number; practiceName?: string;
}) {
  const [tab, setTab] = useState<"preview" | "email">("preview");
  const [copied, setCopied] = useState(false);

  const { data: snap, isLoading } = useQuery<any>({
    queryKey: ["/api/reports/executive-snapshot", practiceId, month, year],
    queryFn: () => fetch(reportUrl("/api/reports/executive-snapshot", practiceId, month, year), { credentials: "include" }).then(r => r.json()),
    enabled: open,
  });

  const periodLabel = snap?.period?.label ?? (month && year
    ? new Date(year, (month ?? 1) - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }));
  const practice = snap?.practiceName ?? practiceName ?? "All Practices";
  const emailBody = snap ? buildEmailTemplate(snap, practice, periodLabel) : "";

  const handleCopy = () => {
    navigator.clipboard.writeText(emailBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    if (snap) generateExecutivePDF(snap, practice, periodLabel);
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Executive Program Snapshot
            <span className="ml-auto text-sm font-normal text-muted-foreground">{practice} · {periodLabel}</span>
          </DialogTitle>
        </DialogHeader>

        {/* Tab switcher */}
        <div className="flex gap-1 border-b shrink-0">
          <button
            onClick={() => setTab("preview")}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === "preview" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            <Printer className="inline h-3.5 w-3.5 mr-1.5" />PDF Snapshot
          </button>
          <button
            onClick={() => setTab("email")}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === "email" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            <Mail className="inline h-3.5 w-3.5 mr-1.5" />Email Template
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-20 text-muted-foreground">
              <RefreshCw className="h-5 w-5 animate-spin mr-2" /> Loading snapshot data…
            </div>
          ) : !snap ? (
            <div className="py-12 text-center text-muted-foreground text-sm">Failed to load snapshot data.</div>
          ) : tab === "preview" ? (
            <div className="p-4 space-y-4">
              {/* Snapshot preview cards */}
              <div className="bg-slate-50 rounded-lg border p-4 space-y-4">
                {/* Header */}
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-[#1a3560] rounded-md flex items-center justify-center text-[#f0b429] font-black text-base">L</div>
                    <div>
                      <div className="font-bold text-[#1a3560] text-sm">Lynk Health</div>
                      <div className="text-xs text-muted-foreground">Care Coordination Platform</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-sm">{practice}</div>
                    <div className="text-xs text-muted-foreground">Program Snapshot — {periodLabel}</div>
                  </div>
                </div>

                {snap.npMultiplier === 0.85 && (
                  <div className="bg-amber-50 border border-amber-200 rounded px-3 py-1 text-xs text-amber-800 font-medium">
                    NP Practice — 85% Medicare Rate Applied
                  </div>
                )}

                {/* Four sections in a 2-col grid */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Enrollment */}
                  <div className="bg-white rounded border p-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">Enrollment</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { v: snap.enrollment?.totalEnrolled ?? 0, l: "Total Enrolled" },
                        { v: `+${snap.enrollment?.newEnrollmentsCount ?? 0}`, l: "New This Period" },
                        { v: snap.enrollment?.unenrollmentsCount ?? 0, l: "Unenrolled" },
                        { v: `${(snap.enrollment?.totalEnrolled ?? 0) - (snap.enrollment?.unenrollmentsCount ?? 0) + (snap.enrollment?.newEnrollmentsCount ?? 0) >= 0 ? "+" : ""}${(snap.enrollment?.totalEnrolled ?? 0) - (snap.enrollment?.unenrollmentsCount ?? 0) + (snap.enrollment?.newEnrollmentsCount ?? 0)}`, l: "Net Change" },
                      ].map(k => (
                        <div key={k.l} className="bg-slate-50 rounded px-2 py-1.5">
                          <div className="font-bold text-lg text-[#1a3560]">{k.v}</div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wide">{k.l}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Clinical Activity */}
                  <div className="bg-white rounded border p-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-2 h-2 rounded-full bg-cyan-600"></div>
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">Clinical Activity</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { v: `${snap.clinicalActivity?.totalMinutes ?? 0}m`, l: "Total Minutes" },
                        { v: `${snap.clinicalActivity?.avgMinutesPerPatient ?? 0}m`, l: "Avg / Patient" },
                        { v: snap.clinicalActivity?.billablePatients20 ?? 0, l: "Billable (20+ min)" },
                        { v: `${snap.clinicalActivity?.billableRate ?? 0}%`, l: "Billable Rate" },
                      ].map(k => (
                        <div key={k.l} className="bg-slate-50 rounded px-2 py-1.5">
                          <div className="font-bold text-lg text-[#1a3560]">{k.v}</div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wide">{k.l}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Revenue */}
                  <div className="bg-white rounded border p-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-2 h-2 rounded-full bg-green-700"></div>
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">Revenue Impact</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { v: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format((snap.revenue?.totalRevenueCents ?? 0) / 100), l: "Est. Collections" },
                        { v: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format((snap.revenue?.revenuePerPatient ?? 0) / 100), l: "Per Patient" },
                        { v: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(((snap.clinicalActivity?.billablePatients20 ?? 0) * Math.round(6200 * (snap.npMultiplier ?? 1))) / 100), l: "Projected" },
                        { v: snap.npMultiplier === 0.85 ? "85% NP" : "100% MD", l: "Medicare Rate" },
                      ].map(k => (
                        <div key={k.l} className="bg-slate-50 rounded px-2 py-1.5">
                          <div className="font-bold text-base text-green-700">{k.v}</div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wide">{k.l}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Program Health */}
                  <div className="bg-white rounded border p-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-2 h-2 rounded-full bg-purple-600"></div>
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">Program Health</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { v: snap.programHealth?.completedCarePlans ?? 0, l: "Active Care Plans" },
                        { v: snap.programHealth?.overdueForContact ?? 0, l: "Overdue for Contact", warn: (snap.programHealth?.overdueForContact ?? 0) > 0 },
                        { v: snap.programHealth?.highRiskCount ?? 0, l: "High-Risk Flags", warn: (snap.programHealth?.highRiskCount ?? 0) > 0 },
                        { v: `${snap.enrollment?.totalEnrolled > 0 ? Math.round(((snap.programHealth?.completedCarePlans ?? 0) / snap.enrollment.totalEnrolled) * 100) : 0}%`, l: "Care Plan Coverage" },
                      ].map(k => (
                        <div key={k.l} className="bg-slate-50 rounded px-2 py-1.5">
                          <div className={`font-bold text-lg ${(k as any).warn ? "text-red-600" : "text-[#1a3560]"}`}>{k.v}</div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wide">{k.l}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* RPM section if active */}
                {snap.rpm?.isActive && (
                  <div className="bg-white rounded border p-3">
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-2 h-2 rounded-full bg-amber-500"></div>
                      <span className="text-xs font-bold uppercase tracking-wide text-slate-700">Remote Patient Monitoring</span>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { v: snap.rpm.devicesDeployed, l: "Deployed" },
                        { v: snap.rpm.devicesTransmitting, l: "Transmitting" },
                        { v: `${snap.rpm.transmissionRate}%`, l: "Compliance" },
                        { v: snap.rpm.alertVolume, l: "Alerts" },
                      ].map(k => (
                        <div key={k.l} className="bg-slate-50 rounded px-2 py-1.5">
                          <div className="font-bold text-lg text-amber-700">{k.v}</div>
                          <div className="text-[10px] text-slate-500 uppercase tracking-wide">{k.l}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t pt-2 flex justify-between text-[10px] text-slate-400">
                  <span>Lynk Health · Confidential</span>
                  <span>lynkhealth.com</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4">
              <div className="bg-slate-50 border rounded-lg p-3 mb-3 text-xs text-slate-600">
                Copy this template and paste it into your email client. Attach the PDF export from the "PDF Snapshot" tab.
              </div>
              <Textarea
                value={emailBody}
                readOnly
                className="font-mono text-xs min-h-[400px] resize-none bg-white"
              />
            </div>
          )}
        </div>

        {/* Action bar */}
        <div className="shrink-0 border-t pt-3 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}><X className="h-4 w-4 mr-1" />Close</Button>
          <div className="flex gap-2">
            {tab === "email" ? (
              <Button size="sm" onClick={handleCopy} className="gap-1.5" disabled={!snap}>
                {copied ? <><Check className="h-4 w-4" />Copied!</> : <><Copy className="h-4 w-4" />Copy Email</>}
              </Button>
            ) : null}
            <Button size="sm" onClick={handlePrint} className="gap-1.5 bg-[#1a3560] hover:bg-[#1a3560]/90" disabled={!snap}>
              <Printer className="h-4 w-4" />
              Download / Print PDF
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Reports Page ─────────────────────────────────────────────────────────
export default function ReportsPage() {
  const [activeTab, setActiveTab] = useState("revenue");
  const [selectedPracticeId, setSelectedPracticeId] = useState<number | undefined>(undefined);
  const [selectedMonth, setSelectedMonth] = useState<{ month: number; year: number } | undefined>(undefined);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);

  const { data: practicesData } = useQuery<{ success: boolean; practices: { id: number; name: string; status: string }[] }>({
    queryKey: ["/api/admin/practices"],
  });
  const practices = (practicesData?.practices ?? []).filter(p => p.status === "active");
  const selectedPractice = practices.find(p => p.id === selectedPracticeId);
  const selectedMonthLabel = selectedMonth
    ? MONTH_OPTIONS.find(o => o.month === selectedMonth.month && o.year === selectedMonth.year)?.label
    : undefined;

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-card px-6 py-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              Client Reporting & Analytics
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">Practice performance reports — revenue, compliance, outcomes, and growth</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* Month filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 min-w-[160px] justify-between">
                  <span className="flex items-center gap-2 truncate">
                    <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{selectedMonthLabel ?? "Current Month"}</span>
                  </span>
                  <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[200px] max-h-64 overflow-y-auto">
                <DropdownMenuItem onSelect={() => setSelectedMonth(undefined)}
                  className={!selectedMonth ? "font-semibold" : ""}>
                  Current Month
                </DropdownMenuItem>
                {MONTH_OPTIONS.map(o => (
                  <DropdownMenuItem key={`${o.year}-${o.month}`}
                    onSelect={() => setSelectedMonth({ month: o.month, year: o.year })}
                    className={selectedMonth?.month === o.month && selectedMonth?.year === o.year ? "font-semibold" : ""}>
                    {o.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Practice filter */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2 min-w-[180px] justify-between">
                  <span className="flex items-center gap-2 truncate">
                    <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{selectedPractice?.name ?? "All Practices"}</span>
                  </span>
                  <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[240px] max-h-64 overflow-y-auto">
                <DropdownMenuItem onSelect={() => setSelectedPracticeId(undefined)}
                  className={!selectedPracticeId ? "font-semibold" : ""}>
                  All Practices
                </DropdownMenuItem>
                {practices.map(p => (
                  <DropdownMenuItem key={p.id} onSelect={() => setSelectedPracticeId(p.id)}
                    className={selectedPracticeId === p.id ? "font-semibold" : ""}>
                    {p.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-[#1a3560] text-[#1a3560] hover:bg-[#1a3560] hover:text-white dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-500 dark:hover:text-white"
              onClick={() => setPdfModalOpen(true)}
            >
              <FileText className="h-4 w-4" /> Executive Snapshot
            </Button>
          </div>
        </div>
      </div>

      <ExecutivePDFModal
        open={pdfModalOpen}
        onClose={() => setPdfModalOpen(false)}
        practiceId={selectedPracticeId}
        month={selectedMonth?.month}
        year={selectedMonth?.year}
        practiceName={selectedPracticeId
          ? practicesData?.practices.find(p => p.id === selectedPracticeId)?.name
          : "All Practices"}
      />

      <div className="px-6 py-6 max-w-7xl mx-auto">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6 flex flex-wrap h-auto gap-1 bg-muted/60 p-1">
            <TabsTrigger value="revenue" className="text-xs">💰 Revenue Summary</TabsTrigger>
            <TabsTrigger value="enrollment" className="text-xs">👥 Enrollment Pipeline</TabsTrigger>
            <TabsTrigger value="rpm" className="text-xs">📡 RPM Compliance</TabsTrigger>
            <TabsTrigger value="outcomes" className="text-xs">🩺 Clinical Outcomes</TabsTrigger>
            <TabsTrigger value="careplan" className="text-xs">📋 Care Plan Compliance</TabsTrigger>
            <TabsTrigger value="value" className="text-xs">⭐ Cumulative Value</TabsTrigger>
            <TabsTrigger value="access" className="text-xs">🔬 ACCESS Model</TabsTrigger>
          </TabsList>

          <TabsContent value="revenue"><RevenueSummary practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
          <TabsContent value="enrollment"><EnrollmentPipeline practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
          <TabsContent value="rpm"><RpmCompliance practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
          <TabsContent value="outcomes"><ClinicalOutcomes practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
          <TabsContent value="careplan"><CarePlanCompliance practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
          <TabsContent value="value"><CumulativeValue practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
          <TabsContent value="access"><AccessPerformance practiceId={selectedPracticeId} month={selectedMonth?.month} year={selectedMonth?.year} /></TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
