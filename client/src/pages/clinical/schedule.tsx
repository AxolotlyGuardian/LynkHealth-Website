import { useState, useMemo } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import { PostCallModal } from "@/components/clinical/post-call-modal";
import { useVoice } from "@/components/voice/VoiceProvider";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Plus,
  Clock,
  Trash2,
  Edit,
  X,
  User,
  ExternalLink,
  Filter,
  Lock,
  Phone,
  Building2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ScheduleEvent {
  id: string;
  title: string;
  eventType: string;
  startTime: string;
  endTime: string;
  status: string;
  outcome: string | null;
  notes: string | null;
  patientId: number | null;
  patientName: string | null;
  patientPhone: string | null;
  patientClinic: string | null;
  participantName: string | null;
  userId: number | null;
  createdAt: string;
  source: "local" | "thoroughcare";
  isCommRisk?: boolean;
}

interface EventFormData {
  title: string;
  eventType: string;
  startTime: string;
  endTime: string;
  patientId: string;
  notes: string;
  status: string;
  isLocked: boolean;
  isAllDay: boolean;
}

const EVENT_TYPE_COLORS: Record<string, string> = {
  call: "bg-blue-100 border-blue-300 text-blue-800",
  outreach_call: "bg-amber-100 border-amber-300 text-amber-800",
  ccm_call: "bg-blue-100 border-blue-400 text-blue-900",
  rpm_call: "bg-green-100 border-green-300 text-green-800",
  bhi_call: "bg-purple-100 border-purple-300 text-purple-800",
  follow_up: "bg-teal-100 border-teal-300 text-teal-800",
  assessment: "bg-violet-100 border-violet-300 text-violet-800",
  appointment: "bg-orange-100 border-orange-300 text-orange-800",
  tc_appointment: "bg-cyan-100 border-cyan-300 text-cyan-800",
  locked: "bg-slate-800 border-slate-900 text-white",
  clinic_day: "bg-rose-100 border-rose-300 text-rose-800",
  pto: "bg-emerald-100 border-emerald-300 text-emerald-800",
  staff_meeting: "bg-indigo-100 border-indigo-300 text-indigo-800",
  outreach_event: "bg-yellow-100 border-yellow-300 text-yellow-800",
  other: "bg-slate-100 border-slate-300 text-slate-800",
};

const EVENT_TYPE_BADGE: Record<string, string> = {
  call: "bg-blue-500 hover:bg-blue-600 text-white",
  outreach_call: "bg-amber-500 hover:bg-amber-600 text-white",
  ccm_call: "bg-blue-700 hover:bg-blue-800 text-white",
  rpm_call: "bg-green-500 hover:bg-green-600 text-white",
  bhi_call: "bg-purple-500 hover:bg-purple-600 text-white",
  follow_up: "bg-teal-500 hover:bg-teal-600 text-white",
  assessment: "bg-violet-500 hover:bg-violet-600 text-white",
  appointment: "bg-orange-500 hover:bg-orange-600 text-white",
  tc_appointment: "bg-cyan-500 hover:bg-cyan-600 text-white",
  locked: "bg-slate-800 hover:bg-slate-900 text-white",
  clinic_day: "bg-rose-500 hover:bg-rose-600 text-white",
  pto: "bg-emerald-500 hover:bg-emerald-600 text-white",
  staff_meeting: "bg-indigo-500 hover:bg-indigo-600 text-white",
  outreach_event: "bg-yellow-500 hover:bg-yellow-600 text-white",
  other: "bg-slate-500 hover:bg-slate-600 text-white",
};

const EVENT_TYPE_LABELS: Record<string, string> = {
  call: "Call",
  outreach_call: "Outreach Call",
  ccm_call: "CCM Call",
  rpm_call: "RPM Call",
  bhi_call: "BHI Call",
  follow_up: "Follow Up",
  assessment: "Assessment",
  appointment: "Appointment",
  tc_appointment: "TC Appt",
  locked: "Locked",
  clinic_day: "Clinic Day",
  pto: "PTO",
  staff_meeting: "Staff Meeting",
  outreach_event: "Outreach Event",
  other: "Other",
};

const EVENT_TYPE_DEFAULT_DURATIONS: Record<string, number> = {
  outreach_call: 5,
  ccm_call: 20,
  rpm_call: 20,
  bhi_call: 20,
  call: 20,
  follow_up: 15,
  assessment: 30,
  appointment: 30,
  clinic_day: 480,
  pto: 480,
  staff_meeting: 60,
  outreach_event: 120,
  other: 30,
};

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getFirstOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function formatDate(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatMonthYear(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function formatDayName(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

function formatTime(isoString: string): string {
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

function toLocalDatetimeString(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function isSameDay(d1: Date, d2: Date): boolean {
  return d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate();
}

const defaultFormData: EventFormData = {
  title: "",
  eventType: "outreach_call",
  startTime: "",
  endTime: "",
  patientId: "",
  notes: "",
  status: "scheduled",
  isLocked: false,
  isAllDay: false,
};

type ViewMode = "week" | "month";
type SourceFilter = "all" | "local" | "thoroughcare";

export default function Schedule() {
  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [weekStart, setWeekStart] = useState(() => getMonday(new Date()));
  const [monthStart, setMonthStart] = useState(() => getFirstOfMonth(new Date()));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<ScheduleEvent | null>(null);
  const [editingEvent, setEditingEvent] = useState<ScheduleEvent | null>(null);
  const [formData, setFormData] = useState<EventFormData>(defaultFormData);
  const [postCallEvent, setPostCallEvent] = useState<ScheduleEvent | null>(null);
  const { toast } = useToast();
  const { makeCall, selectedClinicId, clinicPhones } = useVoice();

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      return d;
    });
  }, [weekStart]);

  const weekEnd = useMemo(() => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + 6);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [weekStart]);

  const monthDays = useMemo(() => {
    const year = monthStart.getFullYear();
    const month = monthStart.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay();
    const days: Date[] = [];
    for (let i = -startOffset; i <= lastDay.getDate() + (6 - lastDay.getDay()) - 1; i++) {
      days.push(new Date(year, month, i + 1));
    }
    return days;
  }, [monthStart]);

  const monthEnd = useMemo(() => {
    return new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0, 23, 59, 59, 999);
  }, [monthStart]);

  const queryStartDate = viewMode === "week" ? weekStart : new Date(monthDays[0]);
  const queryEndDate = viewMode === "week" ? weekEnd : new Date(monthDays[monthDays.length - 1].getFullYear(), monthDays[monthDays.length - 1].getMonth(), monthDays[monthDays.length - 1].getDate(), 23, 59, 59, 999);

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['/api/clinical/events', viewMode, queryStartDate.toISOString()],
    queryFn: async () => {
      const params = new URLSearchParams({
        startDate: queryStartDate.toISOString(),
        endDate: queryEndDate.toISOString(),
      });
      const res = await adminFetch(`/api/clinical/events?${params}`);
      if (!res.ok) return [];
      return res.json() as Promise<ScheduleEvent[]>;
    },
  });

  const filteredEvents = useMemo(() => {
    if (sourceFilter === "all") return events;
    return events.filter(e => e.source === sourceFilter);
  }, [events, sourceFilter]);

  const tcCount = useMemo(() => events.filter(e => e.source === "thoroughcare").length, [events]);
  const localCount = useMemo(() => events.filter(e => e.source === "local").length, [events]);

  const createMutation = useMutation({
    mutationFn: async (data: EventFormData) => {
      const startDate = new Date(data.startTime);
      const durationMin = EVENT_TYPE_DEFAULT_DURATIONS[data.eventType] || 20;
      const endDate = data.endTime ? new Date(data.endTime) : new Date(startDate.getTime() + durationMin * 60000);
      const body = {
        title: data.title,
        eventType: data.eventType,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        patientId: data.patientId ? parseInt(data.patientId) : null,
        notes: data.notes || null,
        status: data.status,
        isLocked: data.isLocked,
        isAllDay: data.isAllDay,
        durationMinutes: durationMin,
      };
      const res = await adminFetch('/api/clinical/events', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/events'] });
      toast({ title: "Event created", description: "New event has been scheduled." });
      closeDialog();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: EventFormData }) => {
      const startDate = new Date(data.startTime);
      const durationMin = EVENT_TYPE_DEFAULT_DURATIONS[data.eventType] || 20;
      const endDate = data.endTime ? new Date(data.endTime) : new Date(startDate.getTime() + durationMin * 60000);
      const body = {
        title: data.title,
        eventType: data.eventType,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        patientId: data.patientId ? parseInt(data.patientId) : null,
        notes: data.notes || null,
        status: data.status,
        isLocked: data.isLocked,
        isAllDay: data.isAllDay,
        durationMinutes: durationMin,
      };
      const res = await adminFetch(`/api/clinical/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/events'] });
      toast({ title: "Event updated", description: "Event has been updated successfully." });
      closeDialog();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await adminFetch(`/api/clinical/events/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/events'] });
      toast({ title: "Event deleted", description: "Event has been removed." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  function closeDialog() {
    setDialogOpen(false);
    setEditingEvent(null);
    setDetailEvent(null);
    setFormData(defaultFormData);
  }

  function openCreate(initialEventType?: string) {
    setEditingEvent(null);
    setDetailEvent(null);
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
    const eventType = initialEventType || "outreach_call";
    const durationMin = EVENT_TYPE_DEFAULT_DURATIONS[eventType] || 20;
    const end = new Date(start.getTime() + durationMin * 60000);
    setFormData({
      ...defaultFormData,
      eventType,
      startTime: toLocalDatetimeString(start),
      endTime: toLocalDatetimeString(end),
    });
    setDialogOpen(true);
  }

  function openEvent(event: ScheduleEvent) {
    if (event.source === "thoroughcare") {
      setDetailEvent(event);
      setEditingEvent(null);
      setDialogOpen(true);
    } else {
      setDetailEvent(null);
      setEditingEvent(event);
      setFormData({
        title: event.title,
        eventType: event.eventType,
        startTime: toLocalDatetimeString(new Date(event.startTime)),
        endTime: event.endTime ? toLocalDatetimeString(new Date(event.endTime)) : "",
        patientId: event.patientId ? String(event.patientId) : "",
        notes: event.notes || "",
        status: event.status,
        isLocked: (event as any).isLocked || false,
        isAllDay: (event as any).isAllDay || false,
      });
      setDialogOpen(true);
    }
  }

  function handleSubmit(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast({ title: "Validation Error", description: "Title is required.", variant: "destructive" });
      return;
    }
    if (!formData.startTime) {
      toast({ title: "Validation Error", description: "Start time is required.", variant: "destructive" });
      return;
    }
    if (editingEvent) {
      updateMutation.mutate({ id: editingEvent.id, data: formData });
    } else {
      createMutation.mutate(formData);
    }
  }

  function navigate(direction: -1 | 1) {
    if (viewMode === "week") {
      setWeekStart((prev) => {
        const d = new Date(prev);
        d.setDate(d.getDate() + direction * 7);
        return d;
      });
    } else {
      setMonthStart((prev) => new Date(prev.getFullYear(), prev.getMonth() + direction, 1));
    }
  }

  function goToToday() {
    setWeekStart(getMonday(new Date()));
    setMonthStart(getFirstOfMonth(new Date()));
  }

  function getEventsForDay(day: Date): ScheduleEvent[] {
    return filteredEvents.filter((event) => {
      const eventDate = new Date(event.startTime);
      return isSameDay(eventDate, day);
    }).sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }

  const today = new Date();
  const isCurrentPeriod = viewMode === "week"
    ? isSameDay(getMonday(today), weekStart)
    : (today.getMonth() === monthStart.getMonth() && today.getFullYear() === monthStart.getFullYear());
  const isMutating = createMutation.isPending || updateMutation.isPending;

  const periodLabel = viewMode === "week"
    ? `${formatDate(weekDays[0])} \u2013 ${formatDate(weekDays[6])}, ${weekDays[6].getFullYear()}`
    : formatMonthYear(monthStart);

  const dayHeaders = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-6 h-6 text-blue-600" />
            Schedule
          </h1>
          <p className="text-sm text-slate-500 mt-1">{periodLabel}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center border rounded-md bg-slate-50">
            <Button
              variant={viewMode === "week" ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs rounded-r-none"
              onClick={() => setViewMode("week")}
            >
              Week
            </Button>
            <Button
              variant={viewMode === "month" ? "default" : "ghost"}
              size="sm"
              className="h-8 text-xs rounded-l-none"
              onClick={() => setViewMode("month")}
            >
              Month
            </Button>
          </div>
          <Button variant="outline" size="sm" onClick={goToToday} disabled={isCurrentPeriod} className="h-8 text-xs">
            Today
          </Button>
          <div className="flex items-center border rounded-md">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(-1)}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(1)}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
          <Button className="gap-2 h-8 text-xs" onClick={openCreate}>
            <Plus className="w-4 h-4" />
            New Event
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs">
        <Filter className="w-3.5 h-3.5 text-slate-400" />
        <Button
          variant={sourceFilter === "all" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[11px] px-2"
          onClick={() => setSourceFilter("all")}
        >
          All ({events.length})
        </Button>
        <Button
          variant={sourceFilter === "local" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[11px] px-2"
          onClick={() => setSourceFilter("local")}
        >
          Local ({localCount})
        </Button>
        <Button
          variant={sourceFilter === "thoroughcare" ? "default" : "outline"}
          size="sm"
          className="h-6 text-[11px] px-2 gap-1"
          onClick={() => setSourceFilter("thoroughcare")}
        >
          <ExternalLink className="w-3 h-3" />
          ThoroughCare ({tcCount})
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-24">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : viewMode === "week" ? (
        <div className="grid grid-cols-7 gap-2">
          {weekDays.map((day) => {
            const dayEvents = getEventsForDay(day);
            const isToday = isSameDay(day, today);
            return (
              <div key={day.toISOString()} className="min-h-[200px]">
                <div
                  className={`text-center py-2 rounded-t-lg border-b-2 ${
                    isToday
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-slate-50 text-slate-700 border-slate-200"
                  }`}
                >
                  <div className="text-xs font-medium uppercase tracking-wide">
                    {formatDayName(day)}
                  </div>
                  <div className={`text-lg font-bold ${isToday ? "text-white" : "text-slate-900"}`}>
                    {day.getDate()}
                  </div>
                </div>
                <div className="space-y-1.5 pt-2 min-h-[160px]">
                  {dayEvents.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center pt-4">No events</p>
                  ) : (
                    dayEvents.map((event) => (
                      <EventCard key={event.id} event={event} onClick={() => openEvent(event)} onDelete={event.source === "local" ? () => deleteMutation.mutate(event.id) : undefined} compact={false} />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div>
          <div className="grid grid-cols-7 gap-px bg-slate-200 rounded-t-lg overflow-hidden">
            {dayHeaders.map((d) => (
              <div key={d} className="bg-slate-50 text-center py-2 text-xs font-medium text-slate-600 uppercase tracking-wide">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px bg-slate-200 rounded-b-lg overflow-hidden">
            {monthDays.map((day, i) => {
              const dayEvents = getEventsForDay(day);
              const isToday = isSameDay(day, today);
              const isCurrentMonth = day.getMonth() === monthStart.getMonth();
              return (
                <div
                  key={i}
                  className={`bg-white min-h-[100px] p-1 ${!isCurrentMonth ? "bg-slate-50/50" : ""}`}
                >
                  <div className={`text-xs font-medium mb-1 text-right px-1 ${
                    isToday ? "bg-blue-600 text-white rounded-full w-6 h-6 flex items-center justify-center ml-auto" :
                    isCurrentMonth ? "text-slate-700" : "text-slate-300"
                  }`}>
                    {day.getDate()}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 3).map((event) => (
                      <EventCard key={event.id} event={event} onClick={() => openEvent(event)} compact={true} />
                    ))}
                    {dayEvents.length > 3 && (
                      <p className="text-[10px] text-slate-400 text-center">+{dayEvents.length - 3} more</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) closeDialog(); else setDialogOpen(true); }}>
        <DialogContent className="sm:max-w-[500px]">
          {detailEvent ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ExternalLink className="w-5 h-5 text-teal-600" />
                  ThoroughCare Appointment
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 pt-2">
                <div>
                  <Label className="text-xs text-slate-500">Title</Label>
                  <p className="text-sm font-medium">{detailEvent.title}</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs text-slate-500">Date & Time</Label>
                    <p className="text-sm">{formatTime(detailEvent.startTime)} {detailEvent.startTime ? new Date(detailEvent.startTime).toLocaleDateString() : ""}</p>
                  </div>
                  <div>
                    <Label className="text-xs text-slate-500">Status</Label>
                    <p className="text-sm capitalize">{detailEvent.status}</p>
                  </div>
                </div>
                {detailEvent.patientName && (
                  <div>
                    <Label className="text-xs text-slate-500">Patient</Label>
                    <p className="text-sm flex items-center gap-1"><User className="w-3.5 h-3.5 text-slate-400" /> {detailEvent.patientName}</p>
                  </div>
                )}
                {detailEvent.patientPhone && (
                  <div>
                    <Label className="text-xs text-slate-500">Phone</Label>
                    <p className="text-sm flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-slate-400" /> {detailEvent.patientPhone}</p>
                  </div>
                )}
                {detailEvent.patientClinic && (
                  <div>
                    <Label className="text-xs text-slate-500">Clinic</Label>
                    <p className="text-sm flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-slate-400" /> {detailEvent.patientClinic}</p>
                  </div>
                )}
                {detailEvent.participantName && (
                  <div>
                    <Label className="text-xs text-slate-500">Participant</Label>
                    <p className="text-sm">{detailEvent.participantName}</p>
                  </div>
                )}
                {detailEvent.notes && (
                  <div>
                    <Label className="text-xs text-slate-500">Notes</Label>
                    <p className="text-sm text-slate-600">{detailEvent.notes}</p>
                  </div>
                )}
                <div className="pt-2">
                  <Badge className="bg-teal-100 text-teal-700 border-teal-200 hover:bg-teal-100">
                    <ExternalLink className="w-3 h-3 mr-1" /> Synced from ThoroughCare
                  </Badge>
                </div>
                <div className="flex items-center justify-between pt-2">
                  {detailEvent.patientId && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50"
                      onClick={() => {
                        setPostCallEvent(detailEvent);
                        closeDialog();
                      }}
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Log Call
                    </Button>
                  )}
                  <Button variant="outline" onClick={closeDialog}>Close</Button>
                </div>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {editingEvent ? (
                    <>
                      <Edit className="w-5 h-5 text-blue-600" />
                      Edit Event
                    </>
                  ) : (
                    <>
                      <Plus className="w-5 h-5 text-blue-600" />
                      New Event
                    </>
                  )}
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="title">Title *</Label>
                  <Input
                    id="title"
                    placeholder="Event title"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Event Type</Label>
                    <Select
                      value={formData.eventType}
                      onValueChange={(val) => {
                        const durationMin = EVENT_TYPE_DEFAULT_DURATIONS[val] || 20;
                        const startDate = formData.startTime ? new Date(formData.startTime) : new Date();
                        const newEnd = toLocalDatetimeString(new Date(startDate.getTime() + durationMin * 60000));
                        setFormData({ ...formData, eventType: val, endTime: newEnd });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="outreach_call">Outreach Call (5 min)</SelectItem>
                        <SelectItem value="ccm_call">CCM Call (20 min)</SelectItem>
                        <SelectItem value="rpm_call">RPM Call (20 min)</SelectItem>
                        <SelectItem value="bhi_call">BHI Call (20 min)</SelectItem>
                        <SelectItem value="call">General Call</SelectItem>
                        <SelectItem value="follow_up">Follow Up</SelectItem>
                        <SelectItem value="assessment">Assessment</SelectItem>
                        <SelectItem value="appointment">Appointment</SelectItem>
                        <SelectItem value="clinic_day">Clinic Day</SelectItem>
                        <SelectItem value="pto">PTO</SelectItem>
                        <SelectItem value="staff_meeting">Staff Meeting</SelectItem>
                        <SelectItem value="outreach_event">Outreach Event</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Status</Label>
                    <Select
                      value={formData.status}
                      onValueChange={(val) => setFormData({ ...formData, status: val })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="scheduled">Scheduled</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                        <SelectItem value="no_show">No Show</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="startTime">Start Time *</Label>
                    <Input
                      id="startTime"
                      type="datetime-local"
                      value={formData.startTime}
                      onChange={(e) => {
                        const newStart = e.target.value;
                        const durationMin = EVENT_TYPE_DEFAULT_DURATIONS[formData.eventType] || 20;
                        const endDate = new Date(new Date(newStart).getTime() + durationMin * 60000);
                        setFormData({ ...formData, startTime: newStart, endTime: toLocalDatetimeString(endDate) });
                      }}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="endTime">End Time <span className="text-slate-400 text-xs">(optional)</span></Label>
                    <Input
                      id="endTime"
                      type="datetime-local"
                      value={formData.endTime}
                      onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                    />
                  </div>
                </div>

                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.isLocked}
                      onChange={(e) => setFormData({ ...formData, isLocked: e.target.checked })}
                      className="rounded border-slate-300 w-4 h-4"
                    />
                    <span className="text-sm font-medium text-slate-700">
                      🔒 Lock this event <span className="font-normal text-slate-500">(patient-confirmed time, cannot be moved)</span>
                    </span>
                  </label>
                </div>

                <div>
                  <Label htmlFor="patientId">Patient ID (optional)</Label>
                  <Input
                    id="patientId"
                    type="number"
                    placeholder="Patient ID"
                    value={formData.patientId}
                    onChange={(e) => setFormData({ ...formData, patientId: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea
                    id="notes"
                    placeholder="Additional notes..."
                    rows={3}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  />
                </div>

                <div className="flex justify-between pt-2">
                  {editingEvent ? (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      className="gap-1"
                      onClick={() => {
                        deleteMutation.mutate(editingEvent.id);
                        closeDialog();
                      }}
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </Button>
                  ) : (
                    <div />
                  )}
                  <div className="flex gap-3">
                    <Button type="button" variant="outline" onClick={closeDialog}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={isMutating}>
                      {isMutating ? "Saving..." : editingEvent ? "Update Event" : "Create Event"}
                    </Button>
                  </div>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {postCallEvent && (
        <PostCallModal
          open={!!postCallEvent}
          onClose={() => setPostCallEvent(null)}
          patientId={postCallEvent.patientId!}
          patientName={postCallEvent.patientName || "Patient"}
          phoneNumber={postCallEvent.patientPhone || undefined}
          callType={
            postCallEvent.eventType.includes("ccm") ? "ccm" :
            postCallEvent.eventType.includes("rpm") ? "rpm" :
            postCallEvent.eventType.includes("bhi") ? "bhi" :
            postCallEvent.eventType.includes("outreach") ? "outreach" : "general"
          }
          onFollowupScheduled={() => setPostCallEvent(null)}
          onCallNextNumber={(phone) => {
            const clinicId = selectedClinicId ?? clinicPhones[0]?.clinicId;
            if (clinicId && postCallEvent.patientId) {
              makeCall({
                toNumber: phone.phoneNumber,
                patientId: postCallEvent.patientId,
                patientName: postCallEvent.patientName || "Patient",
                patientPhoneId: phone.id,
                clinicId,
              });
            }
            setPostCallEvent(null);
          }}
        />
      )}
    </div>
  );
}

function EventCard({ event, onClick, onDelete, compact = false }: { event: ScheduleEvent; onClick: () => void; onDelete?: () => void; compact?: boolean }) {
  const isTc = event.source === "thoroughcare";
  const isLocked = (event as any).isLocked;

  const colorClass = isLocked
    ? EVENT_TYPE_COLORS.locked
    : (EVENT_TYPE_COLORS[event.eventType] || EVENT_TYPE_COLORS.other);
  const lockedBorder = isLocked ? "border-l-4 border-l-slate-900" : isTc ? "border-l-4 border-l-teal-500" : "";

  const callTypeAbbr: Record<string, string> = {
    ccm_call: "CCM", rpm_call: "RPM", bhi_call: "BHI",
    outreach_call: "OUT", follow_up: "F/U",
  };
  const typeTag = callTypeAbbr[event.eventType];

  if (compact) {
    return (
      <div
        className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium truncate border ${colorClass} ${lockedBorder}`}
        onClick={onClick}
        title={`[${EVENT_TYPE_LABELS[event.eventType] || event.eventType}] ${event.title}${event.patientName ? ` - ${event.patientName}` : ""}${isLocked ? " 🔒 Locked" : ""}`}
      >
        {isLocked && <Lock className="w-2.5 h-2.5 inline mr-0.5" />}
        {typeTag && <span className="opacity-70 mr-0.5">[{typeTag}]</span>}
        {formatTime(event.startTime)} {event.title}
      </div>
    );
  }

  return (
    <Card
      className={`cursor-pointer border transition-shadow hover:shadow-md ${colorClass} ${lockedBorder}`}
      onClick={onClick}
    >
      <CardContent className="p-2">
        <div className="flex items-start justify-between gap-1">
          <p className="text-xs font-semibold truncate leading-tight flex items-center gap-1">
            {isLocked && <Lock className="w-3 h-3 shrink-0" />}
            {event.title}
          </p>
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-5 w-5 shrink-0 opacity-60 hover:opacity-100 hover:text-red-600"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <X className="w-3 h-3" />
            </Button>
          )}
        </div>
        {event.patientName && (
          <div className="flex items-center gap-1 mt-0.5">
            <User className="w-3 h-3 opacity-60" />
            <span className="text-[10px] truncate opacity-80">{event.patientName}</span>
          </div>
        )}
        {event.patientPhone && (
          <div className="flex items-center gap-1 mt-0.5">
            <Phone className="w-3 h-3 opacity-60" />
            <span className="text-[10px] truncate opacity-75">{event.patientPhone}</span>
          </div>
        )}
        {event.patientClinic && (
          <div className="flex items-center gap-1 mt-0.5">
            <Building2 className="w-3 h-3 opacity-60" />
            <span className="text-[10px] truncate opacity-75">{event.patientClinic}</span>
          </div>
        )}
        <div className="flex items-center gap-1 mt-1">
          <Clock className="w-3 h-3 opacity-70" />
          <span className="text-[10px]">
            {formatTime(event.startTime)}
          </span>
        </div>
        <div className="flex items-center gap-1 mt-1">
          <Badge className={`text-[9px] px-1 py-0 ${EVENT_TYPE_BADGE[event.eventType] || EVENT_TYPE_BADGE.other}`}>
            {EVENT_TYPE_LABELS[event.eventType] || event.eventType}
          </Badge>
          {isTc && (
            <Badge variant="outline" className="text-[9px] px-1 py-0 border-teal-300 text-teal-700 bg-teal-50">
              TC
            </Badge>
          )}
        </div>
        {event.status !== "scheduled" && (
          <Badge
            variant="outline"
            className="mt-1 text-[9px] px-1 py-0"
          >
            {event.status}
          </Badge>
        )}
        {event.isCommRisk && (
          <Badge className="mt-1 text-[9px] px-1 py-0 bg-orange-100 text-orange-700 border border-orange-200">
            Comm Risk
          </Badge>
        )}
      </CardContent>
    </Card>
  );
}
