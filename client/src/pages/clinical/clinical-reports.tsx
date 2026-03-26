import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import {
  BarChart3, Heart, FlaskConical, Pill, PackageOpen, ClipboardList, Download, Filter,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

type ReportType = "hypertension" | "a1c" | "polypharmacy" | "need-fulfillment" | "coa-activity";

const REPORT_TABS: { value: ReportType; label: string; icon: any; description: string }[] = [
  { value: "hypertension", label: "Hypertension Control", icon: Heart, description: "% of patients at BP target (<140/90)" },
  { value: "a1c", label: "A1C Improvement", icon: FlaskConical, description: "Average A1C change from baseline to current" },
  { value: "polypharmacy", label: "Polypharmacy", icon: Pill, description: "Patients on 9+ medications" },
  { value: "need-fulfillment", label: "Need Fulfillment", icon: PackageOpen, description: "Fulfillment rate, avg days, by need type" },
  { value: "coa-activity", label: "COA Activity", icon: ClipboardList, description: "COA analyses by CM, type, and status" },
];

function downloadCSV(rows: any[], filename: string) {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const csv = [headers.join(","), ...rows.map(r => headers.map(h => JSON.stringify(r[h] ?? "")).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

interface ReportFilters {
  startDate: string;
  endDate: string;
  cmId: string;
  practiceId: string;
}

function FilterPanel({ filters, onApply }: { filters: ReportFilters; onApply: (f: ReportFilters) => void }) {
  const [local, setLocal] = useState<ReportFilters>(filters);
  return (
    <div className="flex flex-wrap items-end gap-3 p-4 bg-slate-50 rounded-lg border">
      <div>
        <Label className="text-xs">Start Date</Label>
        <Input type="date" value={local.startDate} onChange={e => setLocal(f => ({ ...f, startDate: e.target.value }))} className="h-8 mt-1 text-sm" />
      </div>
      <div>
        <Label className="text-xs">End Date</Label>
        <Input type="date" value={local.endDate} onChange={e => setLocal(f => ({ ...f, endDate: e.target.value }))} className="h-8 mt-1 text-sm" />
      </div>
      <div>
        <Label className="text-xs">CM ID (optional)</Label>
        <Input type="number" value={local.cmId} onChange={e => setLocal(f => ({ ...f, cmId: e.target.value }))} className="h-8 mt-1 text-sm w-28" placeholder="All" />
      </div>
      <div>
        <Label className="text-xs">Practice ID (optional)</Label>
        <Input type="number" value={local.practiceId} onChange={e => setLocal(f => ({ ...f, practiceId: e.target.value }))} className="h-8 mt-1 text-sm w-28" placeholder="All" />
      </div>
      <Button size="sm" className="h-8" onClick={() => onApply(local)}>
        <Filter className="h-3.5 w-3.5 mr-1.5" /> Apply Filters
      </Button>
      <Button size="sm" variant="ghost" className="h-8" onClick={() => { const f = { startDate: "", endDate: "", cmId: "", practiceId: "" }; setLocal(f); onApply(f); }}>
        Reset
      </Button>
    </div>
  );
}

function buildParams(filters: ReportFilters) {
  const p = new URLSearchParams();
  if (filters.startDate) p.set("startDate", filters.startDate);
  if (filters.endDate) p.set("endDate", filters.endDate);
  if (filters.cmId) p.set("cmId", filters.cmId);
  if (filters.practiceId) p.set("practiceId", filters.practiceId);
  return p.toString();
}

function HypertensionReport() {
  const [filters, setFilters] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });
  const [applied, setApplied] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/clinical-reports/hypertension-control", applied],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical-reports/hypertension-control?${buildParams(applied)}`);
      return res.json();
    },
  });

  return (
    <div className="space-y-4">
      <FilterPanel filters={filters} onApply={f => { setFilters(f); setApplied(f); }} />
      {isLoading ? <Skeleton className="h-48 w-full" /> : data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-slate-900">{data.summary?.total ?? 0}</p><p className="text-xs text-slate-500">Total Active Patients</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-green-600">{data.summary?.atTarget ?? 0}</p><p className="text-xs text-slate-500">At BP Target</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-blue-600">{data.summary?.pctAtTarget ?? 0}%</p><p className="text-xs text-slate-500">Control Rate</p></CardContent></Card>
          </div>

          {/* Monthly trend table */}
          {(data.trend || []).length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-slate-700 mb-2">Monthly BP Control Trend (% at target &lt;140/90)</h3>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="text-left px-4 py-2 font-semibold text-slate-700">Month</th>
                      <th className="text-left px-4 py-2 font-semibold text-slate-700">Patients Measured</th>
                      <th className="text-left px-4 py-2 font-semibold text-slate-700">At Target</th>
                      <th className="text-left px-4 py-2 font-semibold text-slate-700">Control Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(data.trend || []).map((t: any) => (
                      <tr key={t.month} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-medium">{t.month}</td>
                        <td className="px-4 py-2 text-slate-500">{t.total}</td>
                        <td className="px-4 py-2 text-slate-500">{t.atTarget}</td>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-slate-100 rounded-full h-2 max-w-24">
                              <div className={`h-2 rounded-full ${t.pctAtTarget >= 70 ? "bg-green-500" : t.pctAtTarget >= 50 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${t.pctAtTarget}%` }} />
                            </div>
                            <span className="font-medium text-slate-700">{t.pctAtTarget}%</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => downloadCSV(data.rows || [], "hypertension-control.csv")}>
              <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
            </Button>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-700 mb-2">Patient Detail</h3>
            <div className="rounded-lg border overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Patient</th>
                    <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Care Manager</th>
                    <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Last BP Date</th>
                    <th className="text-left px-4 py-2.5 font-semibold text-slate-700">BP</th>
                    <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {(data.rows || []).length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No data for selected filters</td></tr>
                  ) : (data.rows || []).map((r: any) => (
                    <tr key={r.patientId} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium">{r.patientName}</td>
                      <td className="px-4 py-2.5 text-slate-500">{r.careManagerName || "—"}</td>
                      <td className="px-4 py-2.5 text-slate-500">{r.lastBpDate || "No data"}</td>
                      <td className="px-4 py-2.5">{r.systolic !== null && r.diastolic !== null ? `${r.systolic}/${r.diastolic}` : "—"}</td>
                      <td className="px-4 py-2.5">
                        {r.systolic === null ? <Badge className="bg-slate-100 text-slate-600">No data</Badge> : r.atTarget ? <Badge className="bg-green-100 text-green-700">At target</Badge> : <Badge className="bg-red-100 text-red-700">Not at target</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function A1CReport() {
  const [filters, setFilters] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });
  const [applied, setApplied] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/clinical-reports/a1c-improvement", applied],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical-reports/a1c-improvement?${buildParams(applied)}`);
      return res.json();
    },
  });

  return (
    <div className="space-y-4">
      <FilterPanel filters={filters} onApply={f => { setFilters(f); setApplied(f); }} />
      {isLoading ? <Skeleton className="h-48 w-full" /> : data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-slate-900">{data.summary?.total ?? 0}</p><p className="text-xs text-slate-500">Active Patients</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-blue-600">{data.summary?.withA1cData ?? 0}</p><p className="text-xs text-slate-500">With A1C Data</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className={`text-2xl font-bold ${(data.summary?.avgChange ?? 0) < 0 ? "text-green-600" : "text-red-600"}`}>{data.summary?.avgChange > 0 ? "+" : ""}{data.summary?.avgChange?.toFixed(2) ?? 0}%</p><p className="text-xs text-slate-500">Avg A1C Change</p></CardContent></Card>
          </div>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => downloadCSV(data.rows || [], "a1c-improvement.csv")}>
              <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
            </Button>
          </div>
          <div className="rounded-lg border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Patient</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Care Manager</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Baseline A1C</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Current A1C</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(data.rows || []).length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No data for selected filters</td></tr>
                ) : (data.rows || []).map((r: any) => (
                  <tr key={r.patientId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium">{r.patientName}</td>
                    <td className="px-4 py-2.5 text-slate-500">{r.careManagerName || "—"}</td>
                    <td className="px-4 py-2.5">{r.baselineA1c?.toFixed(1) ?? "—"}%</td>
                    <td className="px-4 py-2.5">{r.currentA1c?.toFixed(1) ?? "—"}%</td>
                    <td className="px-4 py-2.5">
                      {r.change != null ? (
                        <span className={r.improved ? "text-green-600 font-medium" : "text-red-600 font-medium"}>
                          {r.change > 0 ? "+" : ""}{r.change?.toFixed(2)}%
                        </span>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function PolypharmacyReport() {
  const [filters, setFilters] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });
  const [applied, setApplied] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/clinical-reports/polypharmacy", applied],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical-reports/polypharmacy?${buildParams(applied)}`);
      return res.json();
    },
  });

  return (
    <div className="space-y-4">
      <FilterPanel filters={filters} onApply={f => { setFilters(f); setApplied(f); }} />
      {isLoading ? <Skeleton className="h-48 w-full" /> : data && (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-slate-900">{data.summary?.total ?? 0}</p><p className="text-xs text-slate-500">Active Patients</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-red-600">{data.summary?.polypharmacy ?? 0}</p><p className="text-xs text-slate-500">Polypharmacy (9+ meds)</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-amber-600">{data.summary?.pctPolypharmacy ?? 0}%</p><p className="text-xs text-slate-500">Polypharmacy Rate</p></CardContent></Card>
          </div>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => downloadCSV(data.rows || [], "polypharmacy.csv")}>
              <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
            </Button>
          </div>
          <div className="rounded-lg border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Patient</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Care Manager</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Current Meds</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Prior Meds</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(data.rows || []).length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No patients with polypharmacy in selected filters</td></tr>
                ) : (data.rows || []).map((r: any) => (
                  <tr key={r.patientId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium">{r.patientName}</td>
                    <td className="px-4 py-2.5 text-slate-500">{r.careManagerName || "—"}</td>
                    <td className="px-4 py-2.5">
                      <Badge className={r.medicationCount >= 12 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}>{r.medicationCount}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{r.priorMedicationCount ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      {r.medicationTrend > 0 ? (
                        <span className="text-red-600 font-medium">+{r.medicationTrend} ▲</span>
                      ) : r.medicationTrend < 0 ? (
                        <span className="text-green-600 font-medium">{r.medicationTrend} ▼</span>
                      ) : (
                        <span className="text-slate-400">— no change</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function NeedFulfillmentReport() {
  const [filters, setFilters] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });
  const [applied, setApplied] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/clinical-reports/need-fulfillment", applied],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical-reports/need-fulfillment?${buildParams(applied)}`);
      return res.json();
    },
  });

  return (
    <div className="space-y-4">
      <FilterPanel filters={filters} onApply={f => { setFilters(f); setApplied(f); }} />
      {isLoading ? <Skeleton className="h-48 w-full" /> : data && (
        <>
          <div className="grid grid-cols-4 gap-3">
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-slate-900">{data.summary?.totalNeeds ?? 0}</p><p className="text-xs text-slate-500">Total Needs</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-green-600">{data.summary?.fulfilled ?? 0}</p><p className="text-xs text-slate-500">Fulfilled</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-blue-600">{data.summary?.fulfillmentRate ?? 0}%</p><p className="text-xs text-slate-500">Fulfillment Rate</p></CardContent></Card>
            <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-amber-600">{data.summary?.avgDaysToFulfill ?? 0}</p><p className="text-xs text-slate-500">Avg Days to Fulfill</p></CardContent></Card>
          </div>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => downloadCSV(data.byType || [], "need-fulfillment.csv")}>
              <Download className="h-3.5 w-3.5 mr-1.5" /> Export CSV
            </Button>
          </div>
          <div className="rounded-lg border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Need Type</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Total</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Fulfilled</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Fulfillment Rate</th>
                  <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Avg Days</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(data.byType || []).length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No need data for selected filters</td></tr>
                ) : (data.byType || []).map((r: any) => (
                  <tr key={r.type} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium capitalize">{r.type?.replace(/_/g, " ")}</td>
                    <td className="px-4 py-2.5">{r.total}</td>
                    <td className="px-4 py-2.5">{r.fulfilled}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-green-500 rounded-full" style={{ width: `${r.rate}%` }} />
                        </div>
                        <span>{r.rate}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">{r.avgDays > 0 ? `${r.avgDays} days` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function CoaActivityReport() {
  const [filters, setFilters] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });
  const [applied, setApplied] = useState<ReportFilters>({ startDate: "", endDate: "", cmId: "", practiceId: "" });

  const { data, isLoading } = useQuery<any>({
    queryKey: ["/api/clinical-reports/coa-activity", applied],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical-reports/coa-activity?${buildParams(applied)}`);
      return res.json();
    },
  });

  const allCoaRows = data ? [
    ...(data.byCm || []).sort((a: any, b: any) => b.total - a.total).map((r: any) => ({ ...r, _rowType: "byCm" })),
  ] : [];

  return (
    <div className="space-y-4">
      <FilterPanel filters={filters} onApply={f => { setFilters(f); setApplied(f); }} />
      {isLoading ? <Skeleton className="h-48 w-full" /> : data && (
        <>
          <Card><CardContent className="pt-4 text-center"><p className="text-2xl font-bold text-slate-900">{data.total ?? 0}</p><p className="text-xs text-slate-500">Total COA Analyses</p></CardContent></Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-700">By Care Manager</h3>
                <Button variant="outline" size="sm" onClick={() => downloadCSV((data.byCm || []).map((r: any) => ({ cm: r.cmName, total: r.total })), "coa-by-cm.csv")}>
                  <Download className="h-3 w-3 mr-1" /> Export
                </Button>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold text-slate-700">CM</th>
                      <th className="text-left px-3 py-2 font-semibold text-slate-700">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(data.byCm || []).length === 0 ? (
                      <tr><td colSpan={2} className="px-3 py-4 text-center text-slate-400">No data</td></tr>
                    ) : (data.byCm || []).sort((a: any, b: any) => b.total - a.total).map((r: any) => (
                      <tr key={r.cmId} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium">{r.cmName}</td>
                        <td className="px-3 py-2">{r.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-700">By Analysis Type</h3>
                <Button variant="outline" size="sm" onClick={() => downloadCSV((data.byType || []).map((r: any) => ({ type: r.type, total: r.total })), "coa-by-type.csv")}>
                  <Download className="h-3 w-3 mr-1" /> Export
                </Button>
              </div>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold text-slate-700">Type</th>
                      <th className="text-left px-3 py-2 font-semibold text-slate-700">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(data.byType || []).length === 0 ? (
                      <tr><td colSpan={2} className="px-3 py-4 text-center text-slate-400">No data</td></tr>
                    ) : (data.byType || []).sort((a: any, b: any) => b.total - a.total).map((r: any) => (
                      <tr key={r.type} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-medium capitalize">{r.type?.replace(/_/g, " ")}</td>
                        <td className="px-3 py-2">{r.total}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-700">By Status</h3>
              <Button variant="outline" size="sm" onClick={() => downloadCSV(Object.entries(data.byStatus || {}).map(([status, count]) => ({ status, count })), "coa-by-status.csv")}>
                <Download className="h-3 w-3 mr-1" /> Export
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {Object.keys(data.byStatus || {}).length === 0 ? (
                <p className="text-sm text-slate-400">No data for selected filters</p>
              ) : Object.entries(data.byStatus || {}).map(([status, count]: any) => (
                <Badge key={status} className="bg-slate-100 text-slate-700 text-sm">
                  {status.replace(/_/g, " ")}: {count}
                </Badge>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function ClinicalReports() {
  const [activeTab, setActiveTab] = useState<ReportType>("hypertension");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-blue-600" />
          Clinical Reports
        </h1>
        <p className="text-sm text-slate-500 mt-1">Population health analytics and clinical outcome tracking</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {REPORT_TABS.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                activeTab === tab.value
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div>
            {REPORT_TABS.filter(t => t.value === activeTab).map(t => (
              <div key={t.value}>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <t.icon className="h-5 w-5 text-blue-600" />
                  {t.label}
                </CardTitle>
                <p className="text-sm text-slate-500 mt-1">{t.description}</p>
              </div>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {activeTab === "hypertension" && <HypertensionReport />}
          {activeTab === "a1c" && <A1CReport />}
          {activeTab === "polypharmacy" && <PolypharmacyReport />}
          {activeTab === "need-fulfillment" && <NeedFulfillmentReport />}
          {activeTab === "coa-activity" && <CoaActivityReport />}
        </CardContent>
      </Card>
    </div>
  );
}
