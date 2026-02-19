import { useQuery, useMutation } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { queryClient } from "@/lib/queryClient";
import { AlertTriangle, Bell, X, Clock, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface ThresholdAlert {
  id: number;
  patientId: number;
  practiceId: number;
  programType: string;
  currentMinutes: number;
  thresholdMinutes: number;
  monthYear: string;
  severity: string;
  isRead: boolean;
  isDismissed: boolean;
  createdAt: string;
}

function getSeverityConfig(severity: string) {
  switch (severity) {
    case "red":
      return {
        bg: "bg-red-50 border-red-200",
        text: "text-red-800",
        badge: "bg-red-100 text-red-700",
        icon: "text-red-500",
        label: "Critical",
      };
    case "yellow":
      return {
        bg: "bg-amber-50 border-amber-200",
        text: "text-amber-800",
        badge: "bg-amber-100 text-amber-700",
        icon: "text-amber-500",
        label: "Warning",
      };
    case "green":
      return {
        bg: "bg-green-50 border-green-200",
        text: "text-green-800",
        badge: "bg-green-100 text-green-700",
        icon: "text-green-500",
        label: "On Track",
      };
    default:
      return {
        bg: "bg-slate-50 border-slate-200",
        text: "text-slate-800",
        badge: "bg-slate-100 text-slate-700",
        icon: "text-slate-500",
        label: "Info",
      };
  }
}

export function ThresholdAlertsBanner() {
  const now = new Date();
  const monthYear = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const { data: alerts = [] } = useQuery<ThresholdAlert[]>({
    queryKey: ["/api/clinical/threshold-alerts", monthYear],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/threshold-alerts?monthYear=${monthYear}`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const dismissMutation = useMutation({
    mutationFn: async (alertId: number) => {
      await adminFetch(`/api/clinical/threshold-alerts/${alertId}/dismiss`, { method: "PATCH" });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/threshold-alerts"] });
    },
  });

  if (alerts.length === 0) return null;

  const criticalAlerts = alerts.filter(a => a.severity === "red");
  const warningAlerts = alerts.filter(a => a.severity === "yellow");

  return (
    <div className="space-y-2">
      {criticalAlerts.length > 0 && (
        <div className="flex items-center gap-3 p-3 bg-red-50 border border-red-200 rounded-lg">
          <AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-red-800">
              {criticalAlerts.length} patient{criticalAlerts.length > 1 ? "s" : ""} below time threshold
            </p>
            <p className="text-xs text-red-600 mt-0.5">
              These patients need attention before month end to meet the 20-minute requirement.
            </p>
          </div>
          <Badge className="bg-red-100 text-red-700">{criticalAlerts.length}</Badge>
        </div>
      )}
      {warningAlerts.length > 0 && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
          <Clock className="w-5 h-5 text-amber-500 shrink-0" />
          <div className="flex-1">
            <p className="text-sm font-medium text-amber-800">
              {warningAlerts.length} patient{warningAlerts.length > 1 ? "s" : ""} approaching threshold
            </p>
            <p className="text-xs text-amber-600 mt-0.5">
              These patients are between 10-19 minutes for the month.
            </p>
          </div>
          <Badge className="bg-amber-100 text-amber-700">{warningAlerts.length}</Badge>
        </div>
      )}
    </div>
  );
}

export function ThresholdIndicator({ minutes, threshold = 20 }: { minutes: number; threshold?: number }) {
  const pct = Math.min(100, (minutes / threshold) * 100);

  let colorClass = "bg-red-400";
  let textClass = "text-red-600";
  let label = "Below threshold";

  if (minutes >= threshold) {
    colorClass = "bg-green-500";
    textClass = "text-green-600";
    label = "Complete";
  } else if (minutes >= threshold * 0.5) {
    colorClass = "bg-amber-500";
    textClass = "text-amber-600";
    label = "In progress";
  }

  return (
    <div className="flex items-center gap-2">
      <div className="w-16 bg-slate-100 rounded-full h-1.5">
        <div className={`h-1.5 rounded-full transition-all ${colorClass}`} style={{ width: `${pct}%` }} />
      </div>
      <span className={`text-xs font-medium ${textClass}`}>
        {minutes}/{threshold}m
      </span>
      {minutes >= threshold && <CheckCircle2 className="w-3 h-3 text-green-500" />}
    </div>
  );
}
