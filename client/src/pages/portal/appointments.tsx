/**
 * Patient Portal — Appointments Page
 *
 * Displays upcoming and past appointments with details
 * including provider, location, type, and status.
 */
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Calendar, ArrowLeft, Clock, MapPin, User, Loader2,
  CheckCircle2, XCircle, AlertCircle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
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

interface Appointment {
  id: number;
  appointment_date: string;
  appointment_time: string | null;
  appointment_type: string | null;
  status: string;
  provider_name: string | null;
  location: string | null;
  notes: string | null;
  duration_minutes: number | null;
}

const STATUS_CONFIG: Record<string, { color: string; icon: any }> = {
  scheduled: { color: "bg-blue-100 text-blue-700", icon: Calendar },
  confirmed: { color: "bg-green-100 text-green-700", icon: CheckCircle2 },
  completed: { color: "bg-slate-100 text-slate-700", icon: CheckCircle2 },
  cancelled: { color: "bg-red-100 text-red-700", icon: XCircle },
  no_show: { color: "bg-amber-100 text-amber-700", icon: AlertCircle },
};

export default function PortalAppointments() {
  const [, setLocation] = useLocation();
  const session = getPortalSession();

  const { data: upcoming = [], isLoading: loadingUpcoming } = useQuery<Appointment[]>({
    queryKey: ["/api/portal/appointments", "upcoming"],
    queryFn: () => portalFetch("/api/portal/appointments?type=upcoming").then(r => r.json()),
    enabled: !!session,
  });

  const { data: past = [], isLoading: loadingPast } = useQuery<Appointment[]>({
    queryKey: ["/api/portal/appointments", "past"],
    queryFn: () => portalFetch("/api/portal/appointments?type=past").then(r => r.json()),
    enabled: !!session,
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  const AppointmentCard = ({ appt, isPast }: { appt: Appointment; isPast?: boolean }) => {
    const statusCfg = STATUS_CONFIG[appt.status] || STATUS_CONFIG.scheduled;
    const StatusIcon = statusCfg.icon;
    const apptDate = new Date(appt.appointment_date);

    return (
      <Card className={`hover:shadow-md transition-shadow ${isPast ? "opacity-75" : ""}`}>
        <CardContent className="p-4">
          <div className="flex gap-4">
            {/* Date block */}
            <div className="flex-shrink-0 w-16 h-16 bg-blue-50 rounded-lg flex flex-col items-center justify-center">
              <span className="text-xs font-medium text-blue-600 uppercase">
                {apptDate.toLocaleDateString("en-US", { month: "short" })}
              </span>
              <span className="text-2xl font-bold text-blue-900">
                {apptDate.getDate()}
              </span>
            </div>

            {/* Details */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-base truncate">
                  {appt.appointment_type || "Appointment"}
                </h3>
                <Badge className={statusCfg.color}>
                  <StatusIcon className="h-3 w-3 mr-1" aria-hidden="true" />
                  {appt.status}
                </Badge>
              </div>

              <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                {appt.appointment_time && (
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{appt.appointment_time}</span>
                    {appt.duration_minutes && (
                      <span className="text-xs">({appt.duration_minutes} min)</span>
                    )}
                  </div>
                )}
                {appt.provider_name && (
                  <div className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{appt.provider_name}</span>
                  </div>
                )}
                {appt.location && (
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{appt.location}</span>
                  </div>
                )}
              </div>

              {appt.notes && (
                <p className="mt-2 text-sm text-slate-600 bg-slate-50 rounded p-2">
                  {appt.notes}
                </p>
              )}
            </div>
          </div>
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
            <h1 className="text-xl font-bold text-slate-900">Appointments</h1>
            <p className="text-sm text-slate-500">Your upcoming and past appointments</p>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4" id="main-content">
        <Tabs defaultValue="upcoming">
          <TabsList className="mb-4">
            <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
            <TabsTrigger value="past">Past ({past.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="upcoming">
            {loadingUpcoming ? (
              <div className="text-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
              </div>
            ) : upcoming.length > 0 ? (
              <div className="space-y-3">
                {upcoming.map(appt => <AppointmentCard key={appt.id} appt={appt} />)}
              </div>
            ) : (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  <Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" aria-hidden="true" />
                  <p>No upcoming appointments scheduled.</p>
                  <p className="text-sm mt-1">Contact your care team to schedule an appointment.</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="past">
            {loadingPast ? (
              <div className="text-center py-8">
                <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
              </div>
            ) : past.length > 0 ? (
              <div className="space-y-3">
                {past.map(appt => <AppointmentCard key={appt.id} appt={appt} isPast />)}
              </div>
            ) : (
              <Card>
                <CardContent className="py-8 text-center text-muted-foreground">
                  <p>No past appointments found.</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
