import { useQuery } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { useLocation } from "wouter";
import { AlertTriangle, HeartPulse, FlaskConical, PackageOpen, ClipboardList, Pill, ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

interface ClinicalAlert {
  type: string;
  patientId: number;
  patientName: string;
  detail: string;
  link: string;
}

const ALERT_CONFIG: Record<string, { label: string; icon: any; color: string; badgeClass: string }> = {
  elevated_bp: {
    label: "Elevated BP",
    icon: HeartPulse,
    color: "text-red-600",
    badgeClass: "bg-red-100 text-red-700",
  },
  a1c_increase: {
    label: "A1C Increase",
    icon: FlaskConical,
    color: "text-amber-600",
    badgeClass: "bg-amber-100 text-amber-700",
  },
  open_need: {
    label: "Open Need (30+ days)",
    icon: PackageOpen,
    color: "text-orange-600",
    badgeClass: "bg-orange-100 text-orange-700",
  },
  pending_coa: {
    label: "Pending COA Action",
    icon: ClipboardList,
    color: "text-blue-600",
    badgeClass: "bg-blue-100 text-blue-700",
  },
  medication_increase: {
    label: "Medication Increase",
    icon: Pill,
    color: "text-purple-600",
    badgeClass: "bg-purple-100 text-purple-700",
  },
};

export function CmAlertsPanel() {
  const [, navigate] = useLocation();

  const { data, isLoading } = useQuery<{ alerts: ClinicalAlert[] }>({
    queryKey: ["/api/clinical/dashboard/alerts"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/dashboard/alerts");
      if (!res.ok) throw new Error("Failed to load alerts");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const alerts = data?.alerts ?? [];

  if (isLoading) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Clinical Alerts
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (alerts.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Clinical Alerts
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-6 text-slate-400">
            <AlertTriangle className="h-8 w-8 mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-medium text-slate-500">No clinical alerts</p>
            <p className="text-xs text-slate-400 mt-1">All your patients are within normal parameters.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const grouped: Record<string, ClinicalAlert[]> = {};
  for (const alert of alerts) {
    if (!grouped[alert.type]) grouped[alert.type] = [];
    grouped[alert.type].push(alert);
  }

  return (
    <Card className="border-amber-200">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Clinical Alerts
          </CardTitle>
          <Badge className="bg-amber-100 text-amber-700">{alerts.length} alert{alerts.length !== 1 ? "s" : ""}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {Object.entries(grouped).map(([type, typeAlerts]) => {
          const config = ALERT_CONFIG[type] || { label: type, icon: AlertTriangle, color: "text-slate-600", badgeClass: "bg-slate-100 text-slate-700" };
          const Icon = config.icon;
          return (
            <div key={type}>
              <div className="flex items-center gap-2 mb-2">
                <Icon className={`h-4 w-4 ${config.color}`} />
                <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">{config.label}</span>
                <Badge className={`text-[10px] px-1.5 py-0.5 ${config.badgeClass}`}>{typeAlerts.length}</Badge>
              </div>
              <div className="space-y-1 ml-6">
                {typeAlerts.slice(0, 5).map((alert, idx) => (
                  <button
                    key={idx}
                    onClick={() => navigate(alert.link)}
                    className="w-full flex items-center justify-between p-2 rounded-lg border border-slate-100 hover:bg-slate-50 transition-colors text-left group"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 truncate">{alert.patientName}</p>
                      <p className="text-xs text-slate-500 truncate">{alert.detail}</p>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-600 shrink-0 ml-2" />
                  </button>
                ))}
                {typeAlerts.length > 5 && (
                  <p className="text-xs text-slate-400 text-center py-1">+{typeAlerts.length - 5} more</p>
                )}
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
