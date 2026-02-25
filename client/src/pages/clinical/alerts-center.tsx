import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { adminFetch } from "@/lib/admin-auth";
import { Bell, AlertTriangle, Clock, BarChart2, CheckSquare, ChevronRight, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

interface AlertRow {
  patientId: number;
  patientName: string;
  mrn: string | null;
  alertType: string;
  severity: string;
  message: string;
}

interface AlertsData {
  alerts: AlertRow[];
  summary: {
    total: number;
    critical: number;
    warning: number;
    byType: { time: number; risk: number; task: number };
  };
}

const TYPE_META: Record<string, { label: string; icon: typeof Clock; color: string }> = {
  time: { label: "Time Deficit", icon: Clock, color: "text-blue-600" },
  risk: { label: "High Risk", icon: BarChart2, color: "text-purple-600" },
  task: { label: "Overdue Tasks", icon: CheckSquare, color: "text-orange-600" },
  engagement: { label: "Low Engagement", icon: AlertTriangle, color: "text-amber-600" },
};

function SeverityBadge({ severity }: { severity: string }) {
  return (
    <Badge className={severity === "critical" ? "bg-red-100 text-red-700 border-red-200" : "bg-amber-100 text-amber-700 border-amber-200"}>
      {severity === "critical" ? "Critical" : "Warning"}
    </Badge>
  );
}

export default function AlertsCenter() {
  const [activeTab, setActiveTab] = useState("all");

  const { data, isLoading } = useQuery<AlertsData>({
    queryKey: ["/api/clinical/alerts"],
    queryFn: () => adminFetch("/api/clinical/alerts").then(r => r.json()),
    staleTime: 30000,
  });

  const alerts = data?.alerts ?? [];
  const summary = data?.summary;

  const filtered = activeTab === "all" ? alerts : alerts.filter(a => a.alertType === activeTab);
  const criticals = filtered.filter(a => a.severity === "critical");
  const warnings = filtered.filter(a => a.severity === "warning");

  function AlertTable({ rows }: { rows: AlertRow[] }) {
    if (!rows.length) return <p className="text-sm text-slate-400 py-4 text-center">No alerts in this category.</p>;
    return (
      <div className="space-y-1">
        {rows.map((row, i) => {
          const meta = TYPE_META[row.alertType] ?? { label: row.alertType, icon: AlertTriangle, color: "text-slate-600" };
          const Icon = meta.icon;
          return (
            <div key={i} className={`flex items-center gap-3 p-3 rounded-lg border ${row.severity === "critical" ? "bg-red-50 border-red-100" : "bg-amber-50 border-amber-100"}`}>
              <Icon className={`w-4 h-4 shrink-0 ${meta.color}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-800 truncate">{row.patientName}</span>
                  {row.mrn && <span className="text-xs text-slate-400">MRN: {row.mrn}</span>}
                  <SeverityBadge severity={row.severity} />
                  <Badge variant="outline" className={`text-xs ${meta.color} border-current`}>{meta.label}</Badge>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">{row.message}</p>
              </div>
              <Link href={`/clinical/patients/${row.patientId}`}>
                <Button size="sm" variant="ghost" className="gap-1 text-xs shrink-0">
                  View Chart <ChevronRight className="w-3 h-3" />
                </Button>
              </Link>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Bell className="w-6 h-6 text-amber-500" />
          Alerts Center
        </h1>
        <p className="text-sm text-slate-500 mt-1">Real-time clinical alerts across all active patients — review and take action.</p>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-16 gap-2 text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>Computing alerts across all active patients…</span>
        </div>
      )}

      {!isLoading && summary && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Card className="md:col-span-1">
              <CardContent className="pt-4 text-center">
                <p className="text-3xl font-bold text-slate-900">{summary.total}</p>
                <p className="text-xs text-slate-500 mt-1">Total Alerts</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 text-center">
                <p className="text-3xl font-bold text-red-600">{summary.critical}</p>
                <p className="text-xs text-slate-500 mt-1">Critical</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 text-center">
                <p className="text-3xl font-bold text-amber-600">{summary.warning}</p>
                <p className="text-xs text-slate-500 mt-1">Warnings</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 text-center">
                <p className="text-3xl font-bold text-blue-600">{summary.byType.time}</p>
                <p className="text-xs text-slate-500 mt-1">Time Deficits</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 text-center">
                <p className="text-3xl font-bold text-orange-600">{summary.byType.task}</p>
                <p className="text-xs text-slate-500 mt-1">Overdue Tasks</p>
              </CardContent>
            </Card>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="all">All ({alerts.length})</TabsTrigger>
              <TabsTrigger value="time">Time ({summary.byType.time})</TabsTrigger>
              <TabsTrigger value="risk">Risk ({summary.byType.risk})</TabsTrigger>
              <TabsTrigger value="task">Tasks ({summary.byType.task})</TabsTrigger>
            </TabsList>

            <TabsContent value={activeTab}>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-500" />
                    Critical ({criticals.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <AlertTable rows={criticals} />
                </CardContent>
              </Card>

              {warnings.length > 0 && (
                <Card className="mt-4">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      Warnings ({warnings.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AlertTable rows={warnings} />
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}

      {!isLoading && summary?.total === 0 && (
        <div className="text-center py-16 text-slate-400">
          <Bell className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-lg font-medium">No active alerts</p>
          <p className="text-sm mt-1">All active patients are on track.</p>
        </div>
      )}
    </div>
  );
}
