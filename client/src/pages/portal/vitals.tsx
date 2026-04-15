/**
 * Patient Portal — Health Metrics & Vitals Page
 *
 * Displays the patient's vital signs history with charts,
 * allows self-reporting of vitals, and shows latest readings summary.
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Activity, Heart, Thermometer, Droplets, Weight, Wind, Gauge,
  Plus, ArrowLeft, TrendingUp, TrendingDown, Minus, Loader2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getPortalSession } from "./login";

function portalFetch(url: string, options: RequestInit = {}) {
  const session = getPortalSession();
  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.token ?? ""}`,
      ...options.headers,
    },
  });
}

interface Vital {
  id: number;
  vital_type: string;
  value: string;
  unit: string | null;
  source: string;
  notes: string | null;
  recorded_at: string;
}

const VITAL_CONFIG: Record<string, { label: string; icon: any; unit: string; color: string; normalRange?: string }> = {
  blood_pressure: { label: "Blood Pressure", icon: Activity, unit: "mmHg", color: "text-red-600", normalRange: "< 120/80" },
  heart_rate: { label: "Heart Rate", icon: Heart, unit: "bpm", color: "text-pink-600", normalRange: "60-100" },
  blood_glucose: { label: "Blood Glucose", icon: Droplets, unit: "mg/dL", color: "text-blue-600", normalRange: "70-100 (fasting)" },
  weight: { label: "Weight", icon: Weight, unit: "lbs", color: "text-green-600" },
  temperature: { label: "Temperature", icon: Thermometer, unit: "\u00B0F", color: "text-orange-600", normalRange: "97.8-99.1" },
  oxygen_saturation: { label: "Oxygen Saturation", icon: Gauge, unit: "%", color: "text-indigo-600", normalRange: "95-100" },
  respiratory_rate: { label: "Respiratory Rate", icon: Wind, unit: "breaths/min", color: "text-teal-600", normalRange: "12-20" },
};

export default function PortalVitals() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const session = getPortalSession();
  const [selectedType, setSelectedType] = useState<string>("all");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newVital, setNewVital] = useState({ vitalType: "", value: "", notes: "" });

  // Fetch vitals summary (latest of each type)
  const { data: summary = [] } = useQuery<Vital[]>({
    queryKey: ["/api/portal/vitals/summary"],
    queryFn: () => portalFetch("/api/portal/vitals/summary").then(r => r.json()),
    enabled: !!session,
  });

  // Fetch vitals history
  const { data: vitals = [], isLoading } = useQuery<Vital[]>({
    queryKey: ["/api/portal/vitals", selectedType],
    queryFn: () => {
      const params = selectedType !== "all" ? `?type=${selectedType}` : "";
      return portalFetch(`/api/portal/vitals${params}`).then(r => r.json());
    },
    enabled: !!session,
  });

  // Submit vital mutation
  const submitVital = useMutation({
    mutationFn: async (data: { vitalType: string; value: string; notes?: string }) => {
      const res = await portalFetch("/api/portal/vitals", {
        method: "POST",
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to submit vital");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/portal/vitals"] });
      queryClient.invalidateQueries({ queryKey: ["/api/portal/vitals/summary"] });
      setShowAddDialog(false);
      setNewVital({ vitalType: "", value: "", notes: "" });
    },
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")}>
              <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" /> Back
            </Button>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Health Metrics</h1>
              <p className="text-sm text-slate-500">Track and monitor your vital signs</p>
            </div>
          </div>
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-1" aria-hidden="true" /> Record Vital
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Record a Vital Sign</DialogTitle>
              </DialogHeader>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newVital.vitalType && newVital.value) {
                    submitVital.mutate(newVital);
                  }
                }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="vital-type">Vital Type</Label>
                  <Select value={newVital.vitalType} onValueChange={(v) => setNewVital(prev => ({ ...prev, vitalType: v }))}>
                    <SelectTrigger id="vital-type">
                      <SelectValue placeholder="Select vital type" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(VITAL_CONFIG).map(([key, config]) => (
                        <SelectItem key={key} value={key}>{config.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vital-value">
                    Value {newVital.vitalType && VITAL_CONFIG[newVital.vitalType] && (
                      <span className="text-muted-foreground">({VITAL_CONFIG[newVital.vitalType].unit})</span>
                    )}
                  </Label>
                  <Input
                    id="vital-value"
                    value={newVital.value}
                    onChange={(e) => setNewVital(prev => ({ ...prev, value: e.target.value }))}
                    placeholder={newVital.vitalType === "blood_pressure" ? "120/80" : "Enter value"}
                  />
                  {newVital.vitalType && VITAL_CONFIG[newVital.vitalType]?.normalRange && (
                    <p className="text-xs text-muted-foreground">
                      Normal range: {VITAL_CONFIG[newVital.vitalType].normalRange}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vital-notes">Notes (optional)</Label>
                  <Input
                    id="vital-notes"
                    value={newVital.notes}
                    onChange={(e) => setNewVital(prev => ({ ...prev, notes: e.target.value }))}
                    placeholder="Any additional notes"
                  />
                </div>
                <Button type="submit" className="w-full" disabled={!newVital.vitalType || !newVital.value || submitVital.isPending}>
                  {submitVital.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" /> : null}
                  {submitVital.isPending ? "Submitting..." : "Submit"}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 space-y-6" id="main-content">
        {/* Latest Readings Summary */}
        <section aria-label="Latest vital sign readings">
          <h2 className="text-lg font-semibold mb-3">Latest Readings</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {summary.length > 0 ? summary.map((vital) => {
              const config = VITAL_CONFIG[vital.vital_type];
              if (!config) return null;
              const Icon = config.icon;
              return (
                <Card key={vital.vital_type} className="cursor-pointer hover:shadow-md transition-shadow"
                      onClick={() => setSelectedType(vital.vital_type)}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className={`h-4 w-4 ${config.color}`} aria-hidden="true" />
                      <span className="text-xs font-medium text-muted-foreground">{config.label}</span>
                    </div>
                    <p className="text-2xl font-bold">{vital.value}</p>
                    <p className="text-xs text-muted-foreground">{config.unit}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(vital.recorded_at).toLocaleDateString()}
                    </p>
                  </CardContent>
                </Card>
              );
            }) : (
              <div className="col-span-full text-center py-8 text-muted-foreground">
                <Activity className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
                <p>No vitals recorded yet. Use the "Record Vital" button to get started.</p>
              </div>
            )}
          </div>
        </section>

        {/* Filter and History */}
        <section aria-label="Vital signs history">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold">History</h2>
            <Select value={selectedType} onValueChange={setSelectedType}>
              <SelectTrigger className="w-48" aria-label="Filter by vital type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Vitals</SelectItem>
                {Object.entries(VITAL_CONFIG).map(([key, config]) => (
                  <SelectItem key={key} value={key}>{config.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <div className="text-center py-8">
              <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
              <p className="text-sm text-muted-foreground mt-2">Loading vitals...</p>
            </div>
          ) : vitals.length > 0 ? (
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full" role="grid" aria-label="Vitals history table">
                    <thead>
                      <tr className="border-b bg-slate-50">
                        <th className="text-left p-3 text-sm font-medium text-muted-foreground">Type</th>
                        <th className="text-left p-3 text-sm font-medium text-muted-foreground">Value</th>
                        <th className="text-left p-3 text-sm font-medium text-muted-foreground">Source</th>
                        <th className="text-left p-3 text-sm font-medium text-muted-foreground">Date</th>
                        <th className="text-left p-3 text-sm font-medium text-muted-foreground">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vitals.map((vital) => {
                        const config = VITAL_CONFIG[vital.vital_type];
                        const Icon = config?.icon || Activity;
                        return (
                          <tr key={vital.id} className="border-b last:border-0 hover:bg-slate-50">
                            <td className="p-3">
                              <div className="flex items-center gap-2">
                                <Icon className={`h-4 w-4 ${config?.color || "text-gray-500"}`} aria-hidden="true" />
                                <span className="text-sm font-medium">{config?.label || vital.vital_type}</span>
                              </div>
                            </td>
                            <td className="p-3">
                              <span className="text-sm font-semibold">{vital.value}</span>
                              <span className="text-xs text-muted-foreground ml-1">{config?.unit || vital.unit}</span>
                            </td>
                            <td className="p-3">
                              <Badge variant="outline" className="text-xs">
                                {vital.source === "patient_reported_verbal" ? "Self-reported"
                                  : vital.source === "rpm_device" ? "RPM Device"
                                  : vital.source}
                              </Badge>
                            </td>
                            <td className="p-3 text-sm text-muted-foreground">
                              {new Date(vital.recorded_at).toLocaleDateString()} {new Date(vital.recorded_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </td>
                            <td className="p-3 text-sm text-muted-foreground">{vital.notes || "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                <p>No vitals found for the selected filter.</p>
              </CardContent>
            </Card>
          )}
        </section>
      </main>
    </div>
  );
}
