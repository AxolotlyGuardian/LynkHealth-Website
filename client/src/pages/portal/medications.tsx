/**
 * Patient Portal — Medications Page
 *
 * Displays the patient's current and past medications with details
 * including dosage, frequency, prescriber, and status.
 */
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Pill, ArrowLeft, Clock, CheckCircle2, AlertCircle, Calendar,
  Loader2, Info,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getPortalSession } from "./login";

function portalFetch(url: string) {
  const session = getPortalSession();
  return fetch(url, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.token ?? ""}`,
    },
  });
}

interface Medication {
  id: number;
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
  route: string | null;
  prescriber: string | null;
  start_date: string | null;
  end_date: string | null;
  status: string;
  medication_type: string | null;
  notes: string | null;
}

const STATUS_STYLES: Record<string, { bg: string; icon: any }> = {
  active: { bg: "bg-green-100 text-green-700", icon: CheckCircle2 },
  discontinued: { bg: "bg-red-100 text-red-700", icon: AlertCircle },
  on_hold: { bg: "bg-yellow-100 text-yellow-700", icon: Clock },
};

export default function PortalMedications() {
  const [, setLocation] = useLocation();
  const session = getPortalSession();

  const { data: activeMeds = [], isLoading: loadingActive } = useQuery<Medication[]>({
    queryKey: ["/api/portal/medications", "active"],
    queryFn: () => portalFetch("/api/portal/medications?active=true").then(r => r.json()),
    enabled: !!session,
  });

  const { data: allMeds = [], isLoading: loadingAll } = useQuery<Medication[]>({
    queryKey: ["/api/portal/medications", "all"],
    queryFn: () => portalFetch("/api/portal/medications?active=false").then(r => r.json()),
    enabled: !!session,
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  const inactiveMeds = allMeds.filter(m => m.status !== "active");

  const MedicationCard = ({ med }: { med: Medication }) => {
    const statusStyle = STATUS_STYLES[med.status] || STATUS_STYLES.active;
    const StatusIcon = statusStyle.icon;
    return (
      <Card className="hover:shadow-md transition-shadow">
        <CardContent className="p-4">
          <div className="flex items-start justify-between mb-2">
            <div className="flex items-center gap-2">
              <Pill className="h-5 w-5 text-blue-600 flex-shrink-0" aria-hidden="true" />
              <h3 className="font-semibold text-base">{med.medication_name}</h3>
            </div>
            <Badge className={statusStyle.bg}>
              <StatusIcon className="h-3 w-3 mr-1" aria-hidden="true" />
              {med.status}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 mt-3 text-sm">
            {med.dosage && (
              <div>
                <span className="text-muted-foreground">Dosage:</span>
                <span className="ml-1 font-medium">{med.dosage}</span>
              </div>
            )}
            {med.frequency && (
              <div>
                <span className="text-muted-foreground">Frequency:</span>
                <span className="ml-1 font-medium">{med.frequency}</span>
              </div>
            )}
            {med.route && (
              <div>
                <span className="text-muted-foreground">Route:</span>
                <span className="ml-1 font-medium">{med.route}</span>
              </div>
            )}
            {med.medication_type && (
              <div>
                <span className="text-muted-foreground">Type:</span>
                <span className="ml-1 font-medium capitalize">{med.medication_type}</span>
              </div>
            )}
            {med.prescriber && (
              <div>
                <span className="text-muted-foreground">Prescriber:</span>
                <span className="ml-1 font-medium">{med.prescriber}</span>
              </div>
            )}
            {med.start_date && (
              <div>
                <span className="text-muted-foreground">Started:</span>
                <span className="ml-1 font-medium">{new Date(med.start_date).toLocaleDateString()}</span>
              </div>
            )}
          </div>

          {med.notes && (
            <div className="mt-3 p-2 bg-blue-50 rounded-md text-sm flex items-start gap-2">
              <Info className="h-4 w-4 text-blue-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
              <p className="text-blue-800">{med.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")}>
            <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Medications</h1>
            <p className="text-sm text-slate-500">Your current and past medication list</p>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4" id="main-content">
        <Tabs defaultValue="active">
          <TabsList className="mb-4">
            <TabsTrigger value="active">
              Active ({activeMeds.length})
            </TabsTrigger>
            <TabsTrigger value="history">
              History ({inactiveMeds.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="active">
            {loadingActive ? (
              <div className="text-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
                <p className="text-sm text-muted-foreground mt-2">Loading medications...</p>
              </div>
            ) : activeMeds.length > 0 ? (
              <div className="space-y-3">
                {activeMeds.map(med => <MedicationCard key={med.id} med={med} />)}
              </div>
            ) : (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  <Pill className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
                  <p>No active medications on file.</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="history">
            {loadingAll ? (
              <div className="text-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
              </div>
            ) : inactiveMeds.length > 0 ? (
              <div className="space-y-3">
                {inactiveMeds.map(med => <MedicationCard key={med.id} med={med} />)}
              </div>
            ) : (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  <p>No medication history available.</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>

        <div className="mt-6 p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-5 w-5 text-amber-600 mt-0.5 flex-shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium text-amber-800">Important</p>
              <p className="text-sm text-amber-700 mt-1">
                This medication list may not include all medications prescribed by providers outside
                of this care network. Always inform your care team of any medications, supplements,
                or over-the-counter drugs you are taking.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
