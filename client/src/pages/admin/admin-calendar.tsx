import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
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
  Building2,
  Users,
  RefreshCw,
  Phone,
  Mail,
  Search,
  PhoneOutgoing,
  PhoneIncoming,
  Check,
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

interface AdminCalendarEvent {
  id: string;
  title: string;
  eventType: string;
  purpose: string | null;
  programs: string | null;
  startTime: string;
  endTime: string;
  status: string;
  outcome: string | null;
  notes: string | null;
  nextCallDate: string | null;
  patientId: number | null;
  patientName: string | null;
  patientPhone: string | null;
  patientEmail: string | null;
  practiceId: number | null;
  participantName: string | null;
  userId: number | null;
  userName: string | null;
  userRole: string | null;
  createdAt: string;
  source: "local" | "thoroughcare";
}

interface PatientSearchResult {
  id: number;
  name: string;
  phone: string;
  email: string;
}

interface EventFormData {
  title: string;
  eventType: string;
  purpose: string;
  programs: string[];
  startTime: string;
  endTime: string;
  patientId: string;
  assignedUserId: string;
  notes: string;
  status: string;
  outcome: string;
  nextCallDate: string;
}

const EVENT_TYPE_COLORS: Record<string, string> = {
  call: "bg-blue-100 border-blue-300 text-blue-800",
  outbound_call: "bg-blue-100 border-blue-300 text-blue-800",
  inbound_call: "bg-sky-100 border-sky-300 text-sky-800",
  follow_up: "bg-green-100 border-green-300 text-green-800",
  assessment: "bg-purple-100 border-purple-300 text-purple-800",
  appointment: "bg-amber-100 border-amber-300 text-amber-800",
  tc_appointment: "bg-teal-100 border-teal-300 text-teal-800",
  other: "bg-slate-100 border-slate-300 text-slate-800",
};

const EVENT_TYPE_BADGE: Record<string, string> = {
  call: "bg-blue-500 hover:bg-blue-600 text-white",
  outbound_call: "bg-blue-500 hover:bg-blue-600 text-white",
  inbound_call: "bg-sky-500 hover:bg-sky-600 text-white",
  follow_up: "bg-green-500 hover:bg-green-600 text-white",
  assessment: "bg-purple-500 hover:bg-purple-600 text-white",
  appointment: "bg-amber-500 hover:bg-amber-600 text-white",
  tc_appointment: "bg-teal-500 hover:bg-teal-600 text-white",
  other: "bg-slate-500 hover:bg-slate-600 text-white",
};

const EVENT_TYPE_LABELS: Record<string, string> = {
  call: "Call",
  outbound_call: "Outbound Call",
  inbound_call: "Inbound Call",
  follow_up: "Follow Up",
  assessment: "Assessment",
  appointment: "Appointment",
  tc_appointment: "TC Appt",
  other: "Other",
};

const PURPOSE_LABELS: Record<string, string> = {
  rpm_call: "RPM Call",
  ccm_call: "CCM Call",
  bhi_call: "BHI Call",
  intake: "Intake",
  other: "Other",
};

const OUTCOME_LABELS: Record<string, string> = {
  reached: "Reached",
  not_reached: "Not Reached",
  left_voicemail: "Left Voicemail",
  no_answer: "No Answer",
  completed: "Completed",
};

const PROGRAM_OPTIONS = ["CCM", "RPM", "BHI"];

const HOUR_HEIGHT = 80;
const START_HOUR = 5;
const END_HOUR = 22;
const TOTAL_HOURS = END_HOUR - START_HOUR;
const HOURS = Array.from({ length: TOTAL_HOURS + 1 }, (_, i) => i + START_HOUR);

function formatHourLabel(h: number): string {
  if (h === 0 || h === 24) return "12 AM";
  if (h === 12) return "12 PM";
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function getEventEnd(event: AdminCalendarEvent): number {
  if (event.endTime) return new Date(event.endTime).getTime();
  return new Date(event.startTime).getTime() + 30 * 60 * 1000;
}

interface LayoutEvent extends AdminCalendarEvent {
  col: number;
  numCols: number;
}

function layoutDayEvents(events: AdminCalendarEvent[]): LayoutEvent[] {
  if (!events.length) return [];
  const sorted = [...events].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );

  // Group events that overlap into clusters
  const groups: AdminCalendarEvent[][] = [];
  let currentGroup: AdminCalendarEvent[] = [];
  let groupEnd = 0;
  for (const event of sorted) {
    const start = new Date(event.startTime).getTime();
    if (currentGroup.length === 0 || start < groupEnd) {
      currentGroup.push(event);
      groupEnd = Math.max(groupEnd, getEventEnd(event));
    } else {
      groups.push(currentGroup);
      currentGroup = [event];
      groupEnd = getEventEnd(event);
    }
  }
  if (currentGroup.length > 0) groups.push(currentGroup);

  const result: LayoutEvent[] = [];
  for (const group of groups) {
    const colEnds: number[] = [];
    const groupAssigned: { event: AdminCalendarEvent; col: number }[] = [];
    for (const event of group) {
      const start = new Date(event.startTime).getTime();
      let placed = false;
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] <= start) {
          groupAssigned.push({ event, col: c });
          colEnds[c] = getEventEnd(event);
          placed = true;
          break;
        }
      }
      if (!placed) {
        groupAssigned.push({ event, col: colEnds.length });
        colEnds.push(getEventEnd(event));
      }
    }
    const numCols = colEnds.length;
    for (const { event, col } of groupAssigned) {
      result.push({ ...event, col, numCols });
    }
  }
  return result;
}

function getEventPosition(event: AdminCalendarEvent): { top: number; height: number } {
  const start = new Date(event.startTime);
  const startHours = start.getHours() + start.getMinutes() / 60;
  let durationHours = 0.5;
  if (event.endTime) {
    const end = new Date(event.endTime);
    const endHours = end.getHours() + end.getMinutes() / 60;
    durationHours = Math.max(endHours - startHours, 0.25);
  }
  const top = Math.max(0, (startHours - START_HOUR) * HOUR_HEIGHT);
  const height = Math.max(durationHours * HOUR_HEIGHT, 28);
  return { top, height };
}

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
  eventType: "outbound_call",
  purpose: "",
  programs: [],
  startTime: "",
  endTime: "",
  patientId: "",
  assignedUserId: "",
  notes: "",
  status: "scheduled",
  outcome: "",
  nextCallDate: "",
};

type ViewMode = "week" | "month";
type SourceFilter = "all" | "local" | "thoroughcare";

interface Practice {
  id: number;
  name: string;
}

export default function AdminCalendar({ practices }: { practices: Practice[] }) {
  const [viewMode, setViewMode] = useState<ViewMode>("week");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [practiceFilter, setPracticeFilter] = useState<string>("all");
  const [staffFilter, setStaffFilter] = useState<string>("all");
  const [eventTypeFilter, setEventTypeFilter] = useState<string>("all");
  const [weekStart, setWeekStart] = useState(() => getMonday(new Date()));
  const [monthStart, setMonthStart] = useState(() => getFirstOfMonth(new Date()));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailEvent, setDetailEvent] = useState<AdminCalendarEvent | null>(null);
  const [editingEvent, setEditingEvent] = useState<AdminCalendarEvent | null>(null);
  const [formData, setFormData] = useState<EventFormData>(defaultFormData);
  const [patientSearch, setPatientSearch] = useState("");
  const [debouncedPatientSearch, setDebouncedPatientSearch] = useState("");
  const [patientDropdownOpen, setPatientDropdownOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<PatientSearchResult | null>(null);
  const patientSearchRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedPatientSearch(patientSearch), 300);
    return () => clearTimeout(t);
  }, [patientSearch]);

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

  const queryStartDate = viewMode === "week" ? weekStart : new Date(monthDays[0]);
  const queryEndDate = viewMode === "week" ? weekEnd : new Date(monthDays[monthDays.length - 1].getFullYear(), monthDays[monthDays.length - 1].getMonth(), monthDays[monthDays.length - 1].getDate(), 23, 59, 59, 999);

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['/api/clinical/admin/calendar', viewMode, queryStartDate.toISOString(), practiceFilter, staffFilter],
    queryFn: async () => {
      const params = new URLSearchParams({
        startDate: queryStartDate.toISOString(),
        endDate: queryEndDate.toISOString(),
      });
      if (practiceFilter !== "all") params.set("practiceId", practiceFilter);
      if (staffFilter !== "all") params.set("userId", staffFilter);
      const res = await adminFetch(`/api/clinical/admin/calendar?${params}`);
      if (!res.ok) return [];
      return res.json() as Promise<AdminCalendarEvent[]>;
    },
  });

  const { data: adminUsers = [] } = useQuery({
    queryKey: ['/api/clinical/admin/users-list'],
    queryFn: async () => {
      const res = await adminFetch('/api/admin/users');
      if (!res.ok) return [];
      return res.json() as Promise<{ id: number; name: string; email: string; role: string }[]>;
    },
  });

  const { data: patientSearchResults = [] } = useQuery({
    queryKey: ['/api/admin/patients/search', debouncedPatientSearch],
    queryFn: async () => {
      if (!debouncedPatientSearch || debouncedPatientSearch.length < 2) return [];
      const res = await adminFetch(`/api/admin/patients/search?q=${encodeURIComponent(debouncedPatientSearch)}`);
      if (!res.ok) return [];
      const data = await res.json();
      return data.patients as PatientSearchResult[];
    },
    enabled: debouncedPatientSearch.length >= 2,
  });

  const staffOptions = useMemo(() => {
    const careRoles = ["care_coordinator", "enrollment_specialist", "practice_admin"];
    return adminUsers
      .filter(u => careRoles.includes(u.role) || u.role === "super_admin" || u.role === "admin")
      .map(u => ({
        id: u.id,
        name: u.name || u.email,
        role: u.role,
      }));
  }, [adminUsers]);

  const filteredEvents = useMemo(() => {
    let result = events;
    if (sourceFilter !== "all") {
      result = result.filter(e => e.source === sourceFilter);
    }
    if (eventTypeFilter !== "all") {
      result = result.filter(e => e.eventType === eventTypeFilter);
    }
    return result;
  }, [events, sourceFilter, eventTypeFilter]);

  const tcCount = useMemo(() => events.filter(e => e.source === "thoroughcare").length, [events]);
  const localCount = useMemo(() => events.filter(e => e.source === "local").length, [events]);

  function buildEventBody(data: EventFormData) {
    return {
      title: data.title || buildAutoTitle(data),
      eventType: data.eventType,
      purpose: data.purpose || null,
      programs: data.programs.length > 0 ? data.programs.join(",") : null,
      startTime: new Date(data.startTime).toISOString(),
      endTime: new Date(data.endTime).toISOString(),
      patientId: data.patientId ? parseInt(data.patientId) : null,
      assignedUserId: data.assignedUserId ? parseInt(data.assignedUserId) : undefined,
      notes: data.notes || null,
      status: data.status,
      outcome: data.outcome || null,
      nextCallDate: data.nextCallDate ? new Date(data.nextCallDate).toISOString() : null,
    };
  }

  function buildAutoTitle(data: EventFormData): string {
    const parts: string[] = [];
    if (data.eventType) parts.push(EVENT_TYPE_LABELS[data.eventType] || data.eventType);
    if (data.purpose) parts.push(PURPOSE_LABELS[data.purpose] || data.purpose);
    return parts.join(" - ") || "New Event";
  }

  const createMutation = useMutation({
    mutationFn: async (data: EventFormData) => {
      const res = await adminFetch('/api/clinical/events', {
        method: 'POST',
        body: JSON.stringify(buildEventBody(data)),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/admin/calendar'] });
      toast({ title: "Event created", description: "New event has been scheduled." });
      closeDialog();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: EventFormData }) => {
      const res = await adminFetch(`/api/clinical/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify(buildEventBody(data)),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/admin/calendar'] });
      toast({ title: "Event updated" });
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
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/admin/calendar'] });
      toast({ title: "Event deleted" });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const syncTcMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch('/api/clinical/admin/calendar/sync-tc', { method: 'POST' });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: "Sync failed" }));
        throw new Error(errData.error || "Sync failed");
      }
      return res.json() as Promise<{ synced: number; patientsProcessed: number; errors: number; total: number }>;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/admin/calendar'] });
      toast({ title: "Calendar synced", description: `${data.synced} appointments synced from ${data.patientsProcessed} patients` });
    },
    onError: (error: Error) => {
      toast({ title: "Sync failed", description: error.message, variant: "destructive" });
    },
  });

  function closeDialog() {
    setDialogOpen(false);
    setEditingEvent(null);
    setDetailEvent(null);
    setFormData(defaultFormData);
    setPatientSearch("");
    setDebouncedPatientSearch("");
    setSelectedPatient(null);
    setPatientDropdownOpen(false);
  }

  function openCreate() {
    setEditingEvent(null);
    setDetailEvent(null);
    setSelectedPatient(null);
    setPatientSearch("");
    const now = new Date();
    const start = new Date(now);
    start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
    const end = new Date(start);
    end.setHours(end.getHours() + 1);
    setFormData({
      ...defaultFormData,
      startTime: toLocalDatetimeString(start),
      endTime: toLocalDatetimeString(end),
    });
    setDialogOpen(true);
  }

  function openEvent(event: AdminCalendarEvent) {
    if (event.source === "thoroughcare") {
      setDetailEvent(event);
      setEditingEvent(null);
      setDialogOpen(true);
    } else {
      setDetailEvent(null);
      setEditingEvent(event);
      if (event.patientName) {
        setSelectedPatient({
          id: event.patientId!,
          name: event.patientName,
          phone: event.patientPhone || "",
          email: event.patientEmail || "",
        });
        setPatientSearch(event.patientName);
      } else {
        setSelectedPatient(null);
        setPatientSearch("");
      }
      setFormData({
        title: event.title,
        eventType: event.eventType,
        purpose: event.purpose || "",
        programs: event.programs ? event.programs.split(",").map(p => p.trim()) : [],
        startTime: toLocalDatetimeString(new Date(event.startTime)),
        endTime: toLocalDatetimeString(new Date(event.endTime)),
        patientId: event.patientId ? String(event.patientId) : "",
        assignedUserId: event.userId ? String(event.userId) : "",
        notes: event.notes || "",
        status: event.status,
        outcome: event.outcome || "",
        nextCallDate: event.nextCallDate ? toLocalDatetimeString(new Date(event.nextCallDate)) : "",
      });
      setDialogOpen(true);
    }
  }

  function handleSubmit(e: { preventDefault: () => void }) {
    e.preventDefault();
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

  function toggleProgram(program: string) {
    setFormData(prev => ({
      ...prev,
      programs: prev.programs.includes(program)
        ? prev.programs.filter(p => p !== program)
        : [...prev.programs, program],
    }));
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

  function getEventsForDay(day: Date): AdminCalendarEvent[] {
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

  const practiceMap = useMemo(() => {
    const map: Record<number, string> = {};
    for (const p of practices) map[p.id] = p.name;
    return map;
  }, [practices]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center border rounded-md bg-slate-50">
            <Button variant={viewMode === "week" ? "default" : "ghost"} size="sm" className="h-8 text-xs rounded-r-none" onClick={() => setViewMode("week")}>
              Week
            </Button>
            <Button variant={viewMode === "month" ? "default" : "ghost"} size="sm" className="h-8 text-xs rounded-l-none" onClick={() => setViewMode("month")}>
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
            <span className="text-sm font-medium px-2 min-w-[160px] text-center">{periodLabel}</span>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(1)}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="gap-2 h-8 text-xs" onClick={() => syncTcMutation.mutate()} disabled={syncTcMutation.isPending}>
            <RefreshCw className={`w-4 h-4 ${syncTcMutation.isPending ? "animate-spin" : ""}`} />
            {syncTcMutation.isPending ? "Syncing..." : "Sync TC Calendar"}
          </Button>
          <Button className="gap-2 h-8 text-xs" onClick={openCreate}>
            <Plus className="w-4 h-4" />
            New Event
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-3 flex-wrap bg-slate-50 rounded-lg p-3 border">
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Filter className="w-3.5 h-3.5" />
          <span className="font-medium">Filters:</span>
        </div>

        <Select value={practiceFilter} onValueChange={setPracticeFilter}>
          <SelectTrigger className="h-7 text-xs w-[180px]">
            <Building2 className="w-3 h-3 mr-1" />
            <SelectValue placeholder="All Practices" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Practices</SelectItem>
            {practices.map(p => (
              <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={staffFilter} onValueChange={setStaffFilter}>
          <SelectTrigger className="h-7 text-xs w-[180px]">
            <Users className="w-3 h-3 mr-1" />
            <SelectValue placeholder="All Staff" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Staff</SelectItem>
            {staffOptions.map(s => (
              <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={eventTypeFilter} onValueChange={setEventTypeFilter}>
          <SelectTrigger className="h-7 text-xs w-[150px]">
            <SelectValue placeholder="All Types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="call">Call</SelectItem>
            <SelectItem value="follow_up">Follow Up</SelectItem>
            <SelectItem value="assessment">Assessment</SelectItem>
            <SelectItem value="appointment">Appointment</SelectItem>
            <SelectItem value="tc_appointment">TC Appointment</SelectItem>
            <SelectItem value="other">Other</SelectItem>
          </SelectContent>
        </Select>

        <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
          {staffFilter !== "all" && (
            <span className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
              TC appointments hidden — ThoroughCare does not include staff assignment on calls
            </span>
          )}
          <div className="flex items-center gap-1">
            <Button variant={sourceFilter === "all" ? "default" : "outline"} size="sm" className="h-6 text-[11px] px-2" onClick={() => setSourceFilter("all")}>
              All ({events.length})
            </Button>
            <Button variant={sourceFilter === "local" ? "default" : "outline"} size="sm" className="h-6 text-[11px] px-2" onClick={() => setSourceFilter("local")}>
              Local ({localCount})
            </Button>
            <Button variant={sourceFilter === "thoroughcare" ? "default" : "outline"} size="sm" className="h-6 text-[11px] px-2 gap-1" onClick={() => setSourceFilter("thoroughcare")}>
              <ExternalLink className="w-3 h-3" />
              TC ({tcCount})
            </Button>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-24">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
        </div>
      ) : viewMode === "week" ? (
        <div className="overflow-hidden rounded-lg border border-slate-200">
          {/* Day headers */}
          <div className="grid border-b border-slate-200 bg-slate-50" style={{ gridTemplateColumns: "52px repeat(7, 1fr)" }}>
            <div className="border-r border-slate-200" />
            {weekDays.map((day) => {
              const isToday = isSameDay(day, today);
              return (
                <div key={day.toISOString()} className={`text-center py-2 border-r border-slate-200 last:border-r-0 ${isToday ? "bg-blue-600" : ""}`}>
                  <div className={`text-xs font-medium uppercase tracking-wide ${isToday ? "text-blue-100" : "text-slate-500"}`}>
                    {formatDayName(day)}
                  </div>
                  <div className={`text-lg font-bold ${isToday ? "text-white" : "text-slate-900"}`}>
                    {day.getDate()}
                  </div>
                </div>
              );
            })}
          </div>
          {/* Scrollable time grid */}
          <div className="overflow-y-auto" style={{ maxHeight: "620px" }}>
            <div className="relative" style={{ display: "grid", gridTemplateColumns: "52px repeat(7, 1fr)", height: `${TOTAL_HOURS * HOUR_HEIGHT}px` }}>
              {/* Time gutter */}
              <div className="relative border-r border-slate-200 bg-white">
                {HOURS.map((h) => (
                  <div key={h} className="absolute w-full flex justify-end pr-2" style={{ top: `${(h - START_HOUR) * HOUR_HEIGHT}px` }}>
                    <span className="text-[10px] text-slate-400 leading-none -translate-y-[9px]">
                      {formatHourLabel(h)}
                    </span>
                  </div>
                ))}
              </div>
              {/* Day columns */}
              {weekDays.map((day) => {
                const rawEvents = getEventsForDay(day);
                const dayEvents = layoutDayEvents(rawEvents);
                const isToday = isSameDay(day, today);
                return (
                  <div key={day.toISOString()} className={`relative border-r border-slate-200 last:border-r-0 ${isToday ? "bg-blue-50/30" : "bg-white"}`}>
                    {/* Hour lines */}
                    {HOURS.map((h) => (
                      <div key={h} className="absolute w-full border-t border-slate-200" style={{ top: `${(h - START_HOUR) * HOUR_HEIGHT}px` }} />
                    ))}
                    {/* Half-hour lines */}
                    {HOURS.slice(0, -1).map((h) => (
                      <div key={`${h}-half`} className="absolute w-full border-t border-slate-100 border-dashed" style={{ top: `${(h - START_HOUR + 0.5) * HOUR_HEIGHT}px` }} />
                    ))}
                    {/* Events */}
                    {dayEvents.map((event) => {
                      const { top, height } = getEventPosition(event);
                      const isTc = event.source === "thoroughcare";
                      const colW = 100 / event.numCols;
                      const GAP = 2;
                      const leftPct = event.col * colW;
                      return (
                        <div
                          key={event.id}
                          className={`absolute rounded overflow-hidden border cursor-pointer hover:shadow-lg hover:z-20 transition-shadow ${EVENT_TYPE_COLORS[event.eventType] || EVENT_TYPE_COLORS.other} ${isTc ? "border-l-[3px] border-l-teal-500" : ""}`}
                          style={{
                            top: `${top}px`,
                            height: `${height}px`,
                            left: `calc(${leftPct}% + ${GAP}px)`,
                            width: `calc(${colW}% - ${GAP * 2}px)`,
                            zIndex: 10,
                          }}
                          onClick={() => openEvent(event)}
                          title={`${event.title}${event.patientName ? ` — ${event.patientName}` : ""}${event.userName ? ` (${event.userName})` : ""}`}
                        >
                          <div className="px-1.5 py-1 h-full flex flex-col overflow-hidden gap-0.5">
                            <p className="text-[10px] font-bold truncate leading-tight">
                              {formatTime(event.startTime)}{event.patientName ? ` · ${event.patientName}` : ""}
                            </p>
                            <p className="text-[9px] font-medium truncate leading-tight opacity-85">
                              {event.title}
                            </p>
                            {height > 52 && event.userName && (
                              <p className="text-[9px] truncate opacity-60 leading-tight">{event.userName}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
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
                <div key={i} className={`bg-white min-h-[100px] p-1 ${!isCurrentMonth ? "bg-slate-50/50" : ""}`}>
                  <div className={`text-xs font-medium mb-1 text-right px-1 ${
                    isToday ? "bg-blue-600 text-white rounded-full w-6 h-6 flex items-center justify-center ml-auto" :
                    isCurrentMonth ? "text-slate-700" : "text-slate-300"
                  }`}>
                    {day.getDate()}
                  </div>
                  <div className="space-y-0.5">
                    {dayEvents.slice(0, 3).map((event) => (
                      <AdminEventCard key={event.id} event={event} practiceMap={practiceMap} onClick={() => openEvent(event)} compact={true} />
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
                {detailEvent.practiceId && practiceMap[detailEvent.practiceId] && (
                  <div>
                    <Label className="text-xs text-slate-500">Practice</Label>
                    <p className="text-sm flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-slate-400" /> {practiceMap[detailEvent.practiceId]}</p>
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
                <Badge className="bg-teal-100 text-teal-700 border-teal-200 hover:bg-teal-100">
                  <ExternalLink className="w-3 h-3 mr-1" /> Synced from ThoroughCare
                </Badge>
                <div className="flex justify-end pt-2">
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
              <form onSubmit={handleSubmit} className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
                {/* Patient Search */}
                <div>
                  <Label>Patient</Label>
                  <div className="relative" ref={patientSearchRef}>
                    <div className="relative">
                      <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
                      <Input
                        className="pl-8"
                        placeholder="Search patient by name..."
                        value={patientSearch}
                        onChange={(e) => {
                          setPatientSearch(e.target.value);
                          setPatientDropdownOpen(true);
                          if (!e.target.value) {
                            setSelectedPatient(null);
                            setFormData(prev => ({ ...prev, patientId: "" }));
                          }
                        }}
                        onFocus={() => patientSearch.length >= 2 && setPatientDropdownOpen(true)}
                      />
                    </div>
                    {patientDropdownOpen && patientSearchResults.length > 0 && (
                      <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-md shadow-lg max-h-48 overflow-y-auto">
                        {patientSearchResults.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-100 last:border-0"
                            onClick={() => {
                              setSelectedPatient(p);
                              setPatientSearch(p.name);
                              setFormData(prev => ({ ...prev, patientId: String(p.id) }));
                              setPatientDropdownOpen(false);
                            }}
                          >
                            <div className="font-medium text-sm">{p.name}</div>
                            <div className="flex gap-3 mt-0.5">
                              {p.phone && <span className="text-xs text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" />{p.phone}</span>}
                              {p.email && <span className="text-xs text-slate-500 flex items-center gap-1"><Mail className="w-3 h-3" />{p.email}</span>}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {selectedPatient && (
                    <div className="mt-1.5 flex items-center gap-3 px-2.5 py-1.5 bg-blue-50 border border-blue-100 rounded text-xs text-slate-600">
                      <User className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span className="font-medium text-blue-700">{selectedPatient.name}</span>
                      {selectedPatient.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{selectedPatient.phone}</span>}
                      {selectedPatient.email && <span className="flex items-center gap-1 truncate"><Mail className="w-3 h-3" />{selectedPatient.email}</span>}
                      <button type="button" className="ml-auto text-slate-400 hover:text-red-500" onClick={() => { setSelectedPatient(null); setPatientSearch(""); setFormData(prev => ({ ...prev, patientId: "" })); }}>
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Assigned To */}
                <div>
                  <Label>Assigned To</Label>
                  <Select value={formData.assignedUserId} onValueChange={(val) => setFormData({ ...formData, assignedUserId: val })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select staff member..." />
                    </SelectTrigger>
                    <SelectContent>
                      {staffOptions.map(u => (
                        <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Call Type + Purpose */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Call Type</Label>
                    <div className="flex gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, eventType: "outbound_call" })}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border text-sm font-medium transition-colors ${formData.eventType === "outbound_call" ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
                      >
                        <PhoneOutgoing className="w-3.5 h-3.5" /> Outbound
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, eventType: "inbound_call" })}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border text-sm font-medium transition-colors ${formData.eventType === "inbound_call" ? "bg-sky-600 text-white border-sky-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
                      >
                        <PhoneIncoming className="w-3.5 h-3.5" /> Inbound
                      </button>
                    </div>
                  </div>
                  <div>
                    <Label>Purpose</Label>
                    <Select value={formData.purpose} onValueChange={(val) => setFormData({ ...formData, purpose: val })}>
                      <SelectTrigger><SelectValue placeholder="Select purpose..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ccm_call">CCM Call</SelectItem>
                        <SelectItem value="rpm_call">RPM Call</SelectItem>
                        <SelectItem value="bhi_call">BHI Call</SelectItem>
                        <SelectItem value="intake">Intake</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Programs */}
                <div>
                  <Label>Programs</Label>
                  <div className="flex gap-2 mt-1">
                    {PROGRAM_OPTIONS.map(prog => (
                      <button
                        key={prog}
                        type="button"
                        onClick={() => toggleProgram(prog)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium transition-colors ${formData.programs.includes(prog) ? "bg-amber-500 text-white border-amber-500" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
                      >
                        {formData.programs.includes(prog) && <Check className="w-3 h-3" />}
                        {prog}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Start / End Time */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="admin-startTime">Start Time *</Label>
                    <Input id="admin-startTime" type="datetime-local" value={formData.startTime} onChange={(e) => setFormData({ ...formData, startTime: e.target.value })} required />
                  </div>
                  <div>
                    <Label htmlFor="admin-endTime">End Time</Label>
                    <Input id="admin-endTime" type="datetime-local" value={formData.endTime} onChange={(e) => setFormData({ ...formData, endTime: e.target.value })} />
                  </div>
                </div>

                {/* Outcome + Status */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Outcome</Label>
                    <Select value={formData.outcome} onValueChange={(val) => setFormData({ ...formData, outcome: val })}>
                      <SelectTrigger><SelectValue placeholder="Select outcome..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="reached">Reached</SelectItem>
                        <SelectItem value="not_reached">Not Reached</SelectItem>
                        <SelectItem value="left_voicemail">Left Voicemail</SelectItem>
                        <SelectItem value="no_answer">No Answer</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Status</Label>
                    <Select value={formData.status} onValueChange={(val) => setFormData({ ...formData, status: val })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="scheduled">Scheduled</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                        <SelectItem value="no_show">No Show</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <Label htmlFor="admin-notes">Notes</Label>
                  <Textarea id="admin-notes" placeholder="Add notes about this call..." rows={3} value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />
                </div>

                {/* Next Call Date */}
                <div>
                  <Label htmlFor="admin-nextCallDate">Next Call Date / Time</Label>
                  <Input id="admin-nextCallDate" type="datetime-local" value={formData.nextCallDate} onChange={(e) => setFormData({ ...formData, nextCallDate: e.target.value })} />
                </div>

                {/* Actions */}
                <div className="flex justify-between pt-2 border-t">
                  {editingEvent ? (
                    <Button type="button" variant="destructive" size="sm" className="gap-1" onClick={() => { deleteMutation.mutate(editingEvent.id); closeDialog(); }}>
                      <Trash2 className="w-4 h-4" /> Delete
                    </Button>
                  ) : <div />}
                  <div className="flex gap-3">
                    <Button type="button" variant="outline" onClick={closeDialog}>Cancel</Button>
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
    </div>
  );
}

function AdminEventCard({ event, practiceMap, onClick, onDelete, compact = false }: {
  event: AdminCalendarEvent;
  practiceMap: Record<number, string>;
  onClick: () => void;
  onDelete?: () => void;
  compact?: boolean;
}) {
  const isTc = event.source === "thoroughcare";

  if (compact) {
    return (
      <div
        className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium truncate border ${
          EVENT_TYPE_COLORS[event.eventType] || EVENT_TYPE_COLORS.other
        } ${isTc ? "border-l-4 border-l-teal-500" : ""}`}
        onClick={onClick}
        title={`${event.title}${event.patientName ? ` - ${event.patientName}` : ""}${event.userName ? ` (${event.userName})` : ""}`}
      >
        {formatTime(event.startTime)} {event.title}
      </div>
    );
  }

  return (
    <Card
      className={`cursor-pointer border transition-shadow hover:shadow-md ${
        EVENT_TYPE_COLORS[event.eventType] || EVENT_TYPE_COLORS.other
      } ${isTc ? "border-l-4 border-l-teal-500" : ""}`}
      onClick={onClick}
    >
      <CardContent className="p-2">
        <div className="flex items-start justify-between gap-1">
          <p className="text-xs font-semibold truncate leading-tight">{event.title}</p>
          {onDelete && (
            <Button variant="ghost" size="icon" className="h-5 w-5 shrink-0 opacity-60 hover:opacity-100 hover:text-red-600" onClick={(e) => { e.stopPropagation(); onDelete(); }}>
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
        {event.userName && (
          <div className="flex items-center gap-1 mt-0.5">
            <Users className="w-3 h-3 opacity-60" />
            <span className="text-[10px] truncate opacity-80">{event.userName}</span>
          </div>
        )}
        <div className="flex items-center gap-1 mt-1">
          <Clock className="w-3 h-3 opacity-70" />
          <span className="text-[10px]">{formatTime(event.startTime)}</span>
        </div>
        <div className="flex items-center gap-1 mt-1 flex-wrap">
          <Badge className={`text-[9px] px-1 py-0 ${EVENT_TYPE_BADGE[event.eventType] || EVENT_TYPE_BADGE.other}`}>
            {EVENT_TYPE_LABELS[event.eventType] || event.eventType}
          </Badge>
          {isTc && (
            <Badge variant="outline" className="text-[9px] px-1 py-0 border-teal-300 text-teal-700 bg-teal-50">TC</Badge>
          )}
          {event.practiceId && practiceMap[event.practiceId] && (
            <Badge variant="outline" className="text-[9px] px-1 py-0 border-slate-300 text-slate-600">
              {practiceMap[event.practiceId].length > 12 ? practiceMap[event.practiceId].substring(0, 12) + "..." : practiceMap[event.practiceId]}
            </Badge>
          )}
        </div>
        {event.status !== "scheduled" && (
          <Badge variant="outline" className="mt-1 text-[9px] px-1 py-0">{event.status}</Badge>
        )}
      </CardContent>
    </Card>
  );
}
