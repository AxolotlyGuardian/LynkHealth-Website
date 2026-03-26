import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import {
  Users, AlertTriangle, Heart, TrendingUp, FileCheck, ClipboardCheck,
  Globe
} from "lucide-react";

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
    programTypes: string[];
  }[];
}

function StatCard({ icon: Icon, label, value, sub, color }: {
  icon: React.ElementType;
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
}) {
  return (
    <Card>
      <CardContent className="p-5 flex gap-4 items-start">
        <div className={`mt-0.5 p-2.5 rounded-lg ${color || "bg-blue-50"}`}>
          <Icon className="w-5 h-5 text-blue-600" />
        </div>
        <div>
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">{label}</p>
          <p className="text-2xl font-bold text-slate-900 mt-0.5">{value}</p>
          {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function riskBadge(level: string) {
  if (level === "high") return <Badge className="bg-red-100 text-red-700 border-red-200">High</Badge>;
  if (level === "medium") return <Badge className="bg-amber-100 text-amber-700 border-amber-200">Medium</Badge>;
  return <Badge className="bg-green-100 text-green-700 border-green-200">Low</Badge>;
}

function pct(n: number) {
  return `${Math.round(n)}%`;
}

export default function PopulationHealth({
  apiPath = "/api/clinical/population-health",
  patientLinkBase = "/clinical",
}: {
  apiPath?: string;
  patientLinkBase?: string;
} = {}) {
  const { data, isLoading, error } = useQuery<PopulationHealthData>({
    queryKey: [apiPath],
    queryFn: async () => {
      const res = await adminFetch(apiPath);
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  if (isLoading) return (
    <div className="p-8 text-slate-500 text-sm animate-pulse">Loading population health data...</div>
  );

  if (error || !data) return (
    <div className="p-8 text-red-500 text-sm">Failed to load population health data.</div>
  );

  const highPct = data.totalActivePatients > 0 ? (data.highRiskCount / data.totalActivePatients) * 100 : 0;
  const medPct = data.totalActivePatients > 0 ? (data.mediumRiskCount / data.totalActivePatients) * 100 : 0;
  const lowPct = data.totalActivePatients > 0 ? (data.lowRiskCount / data.totalActivePatients) * 100 : 0;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <Globe className="w-6 h-6 text-blue-600" />
        <div>
          <h1 className="text-xl font-bold text-slate-900">Population Health Panel</h1>
          <p className="text-sm text-slate-500">Overview of risk, engagement, and care quality across all active patients</p>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <StatCard icon={Users} label="Active Patients" value={data.totalActivePatients} color="bg-blue-50" />
        <StatCard icon={AlertTriangle} label="High Risk" value={data.highRiskCount}
          sub={`${pct(highPct)} of panel`} color="bg-red-50" />
        <StatCard icon={Heart} label="Avg Risk Score" value={data.avgRiskScore != null ? `${data.avgRiskScore.toFixed(1)}/10` : "—"} color="bg-orange-50" />
        <StatCard icon={TrendingUp} label="Avg Engagement" value={data.avgEngagementScore != null ? `${data.avgEngagementScore.toFixed(1)}/10` : "—"} color="bg-teal-50" />
        <StatCard icon={ClipboardCheck} label="SDOH Screened" value={pct(data.sdohScreeningRate)} color="bg-purple-50" />
        <StatCard icon={FileCheck} label="Consent Rate" value={pct(data.consentRate)} color="bg-green-50" />
      </div>

      {/* Risk Distribution */}
      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-sm">Risk Distribution</CardTitle></CardHeader>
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

      {/* Top Risk Patients */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Top 10 Highest-Risk Patients</CardTitle>
        </CardHeader>
        <CardContent className="pb-2">
          {data.topRiskPatients.length === 0 ? (
            <p className="text-sm text-slate-400 italic py-4 text-center">No high-risk patients found.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              <div className="grid grid-cols-6 text-xs font-medium text-slate-500 uppercase tracking-wide pb-2 px-1">
                <span className="col-span-2">Patient</span>
                <span>MRN</span>
                <span>Risk</span>
                <span>Engagement</span>
                <span>Programs</span>
              </div>
              {data.topRiskPatients.map(p => (
                <div key={p.id} className="grid grid-cols-6 items-center py-2.5 px-1 hover:bg-slate-50 rounded-md">
                  <div className="col-span-2">
                    <Link href={`${patientLinkBase}/patients/${p.id}`}>
                      <span className="text-sm font-medium text-blue-600 hover:underline cursor-pointer">
                        {p.lastName}, {p.firstName}
                      </span>
                    </Link>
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
                  <div className="flex flex-wrap gap-1">
                    {(p.programTypes || []).map(pt => (
                      <Badge key={pt} variant="outline" className="text-[10px] px-1 py-0">{pt}</Badge>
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
