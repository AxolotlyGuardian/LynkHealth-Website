import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adminFetch } from "@/lib/admin-auth";
import { Clock, Plus, Trash2, Loader2, BarChart3, Users, Timer, CheckSquare, Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell } from "recharts";

interface StaffPerformance {
  staffTcId: string;
  staffName: string;
  staffRole: string;
  totalMinutes: number;
  uniquePatients: number;
  taskCount: number;
  activeDays: number;
  avgTimePerPatient: number;
  combinedScore: number;
  patientsScore: number;
  timeScore: number;
  taskScore: number;
  daysScore: number;
  programs: Record<string, { minutes: number; patients: number; tasks: number }>;
}

interface TimeEntry {
  id: number;
  callSessionId: number | null;
  clinicianId: number;
  practiceId: number | null;
  programType: string;
  date: string;
  durationMinutes: number;
  notes: string | null;
  createdAt: string;
}

interface TcTimeLog {
  id: number;
  staffName: string;
  staffRole: string;
  programType: string;
  minutes: number;
  logDate: string;
  department: string | null;
  practiceId: number | null;
}

interface TimeTrackingPageProps {
  practices: { id: number; name: string }[];
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH_LABELS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PROGRAM_TYPES = ["CCM", "PCM", "BHI", "RPM", "RTM", "APCM", "CCCM", "CCO", "AWV"];

const STAFF_COLORS = [
  "#e74c3c", "#e67e22", "#f1c40f", "#2ecc71", "#1abc9c",
  "#3498db", "#9b59b6", "#e91e63", "#00bcd4", "#ff9800",
  "#8bc34a", "#795548", "#607d8b", "#ff5722", "#673ab7",
  "#009688", "#cddc39", "#ffc107", "#03a9f4", "#4caf50",
];

const METRIC_COLORS = {
  patients: "#8b5cf6",
  timePerPatient: "#f59e0b",
  tasks: "#10b981",
  activeDays: "#3b82f6",
};

function getInitials(name: string) {
  const parts = name.split(" ").filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
}

export default function TimeTrackingPage({ practices }: TimeTrackingPageProps) {
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [staffData, setStaffData] = useState<StaffPerformance[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStaff, setSelectedStaff] = useState<Set<string>>(new Set());
  const [activeMetrics, setActiveMetrics] = useState({
    patients: true,
    timePerPatient: true,
    tasks: true,
    activeDays: true,
  });

  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formProgram, setFormProgram] = useState("");
  const [formDate, setFormDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [formMinutes, setFormMinutes] = useState("");
  const [formPractice, setFormPractice] = useState<number | "">("");
  const [formNotes, setFormNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"chart" | "entries">("chart");

  const [tcLogs, setTcLogs] = useState<TcTimeLog[]>([]);
  const [tcLogsLoading, setTcLogsLoading] = useState(false);
  const [tcLogsMeta, setTcLogsMeta] = useState({ totalCount: 0, totalPages: 1, currentPage: 1, totalMinutes: 0, uniqueStaff: 0, uniquePrograms: 0 });
  const [tcFilterStaff, setTcFilterStaff] = useState("");
  const [tcFilterProgram, setTcFilterProgram] = useState("");
  const [tcPage, setTcPage] = useState(1);

  useEffect(() => {
    loadStaffPerformance();
    loadEntries();
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    if (viewMode === "entries") loadTcLogs();
  }, [viewMode, selectedMonth, selectedYear, tcFilterStaff, tcFilterProgram, tcPage]);

  const loadStaffPerformance = async () => {
    setLoading(true);
    try {
      const res = await adminFetch(`/api/admin/staff-performance?month=${MONTHS[selectedMonth]}&year=${selectedYear}`);
      const data = await res.json();
      if (data.success) {
        setStaffData(data.staff);
        setSelectedStaff(new Set(data.staff.map((s: StaffPerformance) => s.staffTcId || s.staffName)));
      }
    } catch (err) {
      console.error("Failed to load staff performance:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadEntries = async () => {
    try {
      const res = await adminFetch("/api/admin/time-entries");
      const data = await res.json();
      if (data.success) setEntries(data.entries);
    } catch (err) {
      console.error("Failed to load time entries:", err);
    }
  };

  const loadTcLogs = async () => {
    setTcLogsLoading(true);
    try {
      const params = new URLSearchParams({
        month: MONTHS[selectedMonth],
        year: String(selectedYear),
        page: String(tcPage),
        limit: "50",
      });
      if (tcFilterStaff) params.set("staffName", tcFilterStaff);
      if (tcFilterProgram) params.set("programType", tcFilterProgram);
      const res = await adminFetch(`/api/admin/tc-time-logs?${params}`);
      const data = await res.json();
      if (data.success) {
        setTcLogs(data.logs);
        setTcLogsMeta({
          totalCount: data.totalCount,
          totalPages: data.totalPages,
          currentPage: data.currentPage,
          totalMinutes: data.totalMinutes,
          uniqueStaff: data.uniqueStaff,
          uniquePrograms: data.uniquePrograms,
        });
      }
    } catch (err) {
      console.error("Failed to load TC time logs:", err);
    } finally {
      setTcLogsLoading(false);
    }
  };

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear(selectedYear - 1);
    } else {
      setSelectedMonth(selectedMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear(selectedYear + 1);
    } else {
      setSelectedMonth(selectedMonth + 1);
    }
  };

  const toggleStaff = (id: string) => {
    setSelectedStaff(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllStaff = () => {
    if (selectedStaff.size === staffData.length) {
      setSelectedStaff(new Set());
    } else {
      setSelectedStaff(new Set(staffData.map(s => s.staffTcId || s.staffName)));
    }
  };

  const filteredStaff = useMemo(() =>
    staffData.filter(s => selectedStaff.has(s.staffTcId || s.staffName)),
    [staffData, selectedStaff]
  );

  const chartData = useMemo(() =>
    filteredStaff.map(s => ({
      name: s.staffName.split(" ").map(p => p.length > 10 ? p.substring(0, 8) + "..." : p).join(" "),
      fullName: s.staffName,
      initials: getInitials(s.staffName),
      patients: s.patientsScore,
      timePerPatient: s.timeScore,
      tasks: s.taskScore,
      activeDays: s.daysScore,
      combinedScore: s.combinedScore,
      rawPatients: s.uniquePatients,
      rawMinutes: s.totalMinutes,
      rawTasks: s.taskCount,
      rawDays: s.activeDays,
      rawAvgTime: s.avgTimePerPatient,
    })),
    [filteredStaff]
  );

  const handleSubmit = async () => {
    setFormError(null);
    if (!formProgram) return setFormError("Program type is required");
    if (!formDate) return setFormError("Date is required");
    if (!formMinutes || parseInt(formMinutes) < 1) return setFormError("Duration must be at least 1 minute");

    setSaving(true);
    try {
      const res = await adminFetch("/api/admin/time-entries", {
        method: "POST",
        body: JSON.stringify({
          programType: formProgram,
          date: formDate,
          durationMinutes: parseInt(formMinutes),
          practiceId: formPractice || undefined,
          notes: formNotes || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowForm(false);
        setFormProgram("");
        setFormMinutes("");
        setFormNotes("");
        setFormError(null);
        loadEntries();
      } else {
        setFormError(data.message);
      }
    } catch (err) {
      setFormError("Failed to create time entry");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this time entry?")) return;
    try {
      await adminFetch(`/api/admin/time-entries/${id}`, { method: "DELETE" });
      setEntries((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      console.error("Failed to delete:", err);
    }
  };

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0]?.payload;
      return (
        <div className="bg-slate-800 text-white p-3 rounded-lg shadow-lg text-sm">
          <p className="font-semibold mb-1">{data?.fullName}</p>
          <p className="text-amber-300 font-bold mb-2">Combined Score: {data?.combinedScore}</p>
          <div className="space-y-1 text-xs">
            <p><span className="text-purple-300">Patients:</span> {data?.rawPatients} ({data?.patients}pts)</p>
            <p><span className="text-amber-300">Avg Time/Patient:</span> {data?.rawAvgTime}min ({data?.timePerPatient}pts)</p>
            <p><span className="text-emerald-300">Tasks:</span> {data?.rawTasks} ({data?.tasks}pts)</p>
            <p><span className="text-blue-300">Active Days:</span> {data?.rawDays} ({data?.activeDays}pts)</p>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-slate-800">Staff Performance</h2>
          <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-1">
            <Button variant={viewMode === "chart" ? "default" : "ghost"} size="sm" onClick={() => setViewMode("chart")} className="gap-1 text-xs h-7">
              <BarChart3 className="w-3.5 h-3.5" />
              Chart
            </Button>
            <Button variant={viewMode === "entries" ? "default" : "ghost"} size="sm" onClick={() => setViewMode("entries")} className="gap-1 text-xs h-7">
              <Clock className="w-3.5 h-3.5" />
              Entries
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: METRIC_COLORS.patients }} />
              <input type="checkbox" className="sr-only" checked={activeMetrics.patients} onChange={() => setActiveMetrics(m => ({ ...m, patients: !m.patients }))} />
              <span className={activeMetrics.patients ? "text-slate-700" : "text-slate-400 line-through"}>Unique Patients</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: METRIC_COLORS.timePerPatient }} />
              <input type="checkbox" className="sr-only" checked={activeMetrics.timePerPatient} onChange={() => setActiveMetrics(m => ({ ...m, timePerPatient: !m.timePerPatient }))} />
              <span className={activeMetrics.timePerPatient ? "text-slate-700" : "text-slate-400 line-through"}>Time per Patient</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: METRIC_COLORS.tasks }} />
              <input type="checkbox" className="sr-only" checked={activeMetrics.tasks} onChange={() => setActiveMetrics(m => ({ ...m, tasks: !m.tasks }))} />
              <span className={activeMetrics.tasks ? "text-slate-700" : "text-slate-400 line-through"}>Task Completion</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <div className="w-3 h-3 rounded" style={{ backgroundColor: METRIC_COLORS.activeDays }} />
              <input type="checkbox" className="sr-only" checked={activeMetrics.activeDays} onChange={() => setActiveMetrics(m => ({ ...m, activeDays: !m.activeDays }))} />
              <span className={activeMetrics.activeDays ? "text-slate-700" : "text-slate-400 line-through"}>Active Days</span>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handlePrevMonth}><ChevronLeft className="w-4 h-4" /></Button>
            <span className="text-sm font-medium text-slate-700 min-w-[140px] text-center">
              {MONTH_LABELS[selectedMonth]} {selectedYear}
            </span>
            <Button variant="ghost" size="sm" onClick={handleNextMonth}><ChevronRight className="w-4 h-4" /></Button>
          </div>
        </div>
      </div>

      {viewMode === "chart" ? (
        <div className="flex gap-4">
          <div className="w-64 shrink-0">
            <Card className="h-full">
              <CardContent className="p-0">
                <div className="flex items-center gap-2 p-3 border-b bg-slate-50">
                  <input
                    type="checkbox"
                    checked={selectedStaff.size === staffData.length && staffData.length > 0}
                    onChange={toggleAllStaff}
                    className="rounded border-slate-300"
                  />
                  <span className="text-xs font-semibold text-slate-600 uppercase tracking-wide">User</span>
                </div>
                <div className="max-h-[560px] overflow-y-auto">
                  {loading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                    </div>
                  ) : staffData.length === 0 ? (
                    <div className="p-4 text-center text-sm text-slate-400">
                      No staff data for this month. Run a ThoroughCare sync first.
                    </div>
                  ) : (
                    staffData.map((staff, idx) => {
                      const id = staff.staffTcId || staff.staffName;
                      const isSelected = selectedStaff.has(id);
                      const color = STAFF_COLORS[idx % STAFF_COLORS.length];
                      return (
                        <div
                          key={id}
                          className={`flex items-center gap-2 px-3 py-2 border-b border-slate-100 cursor-pointer hover:bg-slate-50 transition-colors ${!isSelected ? "opacity-50" : ""}`}
                          onClick={() => toggleStaff(id)}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            className="rounded border-slate-300 shrink-0"
                          />
                          <span className="text-sm font-bold text-slate-700 min-w-[28px] text-right">{staff.combinedScore}</span>
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                            style={{ backgroundColor: color }}
                          >
                            {getInitials(staff.staffName)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-800 truncate">{staff.staffName}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="flex-1 min-w-0">
            <Card className="h-full">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Combined Score</CardTitle>
              </CardHeader>
              <CardContent className="px-2 pb-4">
                {loading ? (
                  <div className="flex items-center justify-center py-20">
                    <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
                  </div>
                ) : chartData.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                    <Users className="w-12 h-12 mb-3" />
                    <p>No staff data available. Sync from ThoroughCare to populate.</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={480}>
                    <BarChart data={chartData} margin={{ top: 20, right: 10, left: 10, bottom: 80 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="name"
                        angle={-45}
                        textAnchor="end"
                        height={80}
                        interval={0}
                        tick={{ fontSize: 11, fill: "#64748b" }}
                      />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#64748b" }} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend
                        verticalAlign="top"
                        height={36}
                        formatter={(value: string) => {
                          const labels: Record<string, string> = {
                            patients: "Unique Patients",
                            timePerPatient: "Time per Patient",
                            tasks: "Task Completion",
                            activeDays: "Active Days",
                          };
                          return <span className="text-xs text-slate-600">{labels[value] || value}</span>;
                        }}
                      />
                      {activeMetrics.patients && (
                        <Bar dataKey="patients" stackId="score" fill={METRIC_COLORS.patients} radius={[0, 0, 0, 0]} />
                      )}
                      {activeMetrics.timePerPatient && (
                        <Bar dataKey="timePerPatient" stackId="score" fill={METRIC_COLORS.timePerPatient} radius={[0, 0, 0, 0]} />
                      )}
                      {activeMetrics.tasks && (
                        <Bar dataKey="tasks" stackId="score" fill={METRIC_COLORS.tasks} radius={[0, 0, 0, 0]} />
                      )}
                      {activeMetrics.activeDays && (
                        <Bar dataKey="activeDays" stackId="score" fill={METRIC_COLORS.activeDays} radius={[4, 4, 0, 0]} />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm text-slate-500 flex-1">ThoroughCare time logs for {MONTH_LABELS[selectedMonth]} {selectedYear}</p>
            <select
              value={tcFilterStaff}
              onChange={(e) => { setTcFilterStaff(e.target.value); setTcPage(1); }}
              className="px-3 py-1.5 border border-slate-200 rounded-full text-xs bg-white"
            >
              <option value="">All Staff</option>
              {staffData.map(s => (
                <option key={s.staffTcId} value={s.staffName}>{s.staffName}</option>
              ))}
            </select>
            <select
              value={tcFilterProgram}
              onChange={(e) => { setTcFilterProgram(e.target.value); setTcPage(1); }}
              className="px-3 py-1.5 border border-slate-200 rounded-full text-xs bg-white"
            >
              <option value="">All Programs</option>
              {PROGRAM_TYPES.map(pt => (
                <option key={pt} value={pt}>{pt}</option>
              ))}
            </select>
            <Button onClick={() => setShowForm(!showForm)} className="gap-2" size="sm">
              <Plus className="w-4 h-4" />
              Log Time
            </Button>
          </div>

          {showForm && (
            <Card className="border-blue-200">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-base">Log Time Entry</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-3">
                {formError && (
                  <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{formError}</p>
                )}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Program *</label>
                    <select value={formProgram} onChange={(e) => setFormProgram(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-white">
                      <option value="">Select...</option>
                      {PROGRAM_TYPES.map((pt) => (<option key={pt} value={pt}>{pt}</option>))}
                    </select>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Date *</label>
                    <input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm" />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Duration (minutes) *</label>
                    <input type="number" min="1" max="480" value={formMinutes} onChange={(e) => setFormMinutes(e.target.value)} placeholder="30" className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm" />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-slate-700 block mb-1">Practice</label>
                    <select value={formPractice} onChange={(e) => setFormPractice(e.target.value ? Number(e.target.value) : "")} className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm bg-white">
                      <option value="">Select...</option>
                      {practices.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-700 block mb-1">Notes</label>
                  <textarea value={formNotes} onChange={(e) => setFormNotes(e.target.value)} rows={2} placeholder="Optional notes..." className="w-full px-3 py-2 border border-slate-200 rounded-md text-sm resize-y" />
                </div>
                <div className="flex gap-2">
                  <Button onClick={handleSubmit} disabled={saving} className="gap-2">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Save Entry
                  </Button>
                  <Button variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-blue-600">{tcLogsMeta.totalCount.toLocaleString()}</p>
                <p className="text-xs text-slate-500">Total Entries</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-green-600">
                  {Math.floor(tcLogsMeta.totalMinutes / 60).toLocaleString()}h {tcLogsMeta.totalMinutes % 60}m
                </p>
                <p className="text-xs text-slate-500">Total Time</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-purple-600">
                  {tcLogsMeta.totalCount > 0 ? Math.round(tcLogsMeta.totalMinutes / tcLogsMeta.totalCount) : 0}m
                </p>
                <p className="text-xs text-slate-500">Avg per Entry</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 text-center">
                <p className="text-2xl font-bold text-teal-600">{tcLogsMeta.uniqueStaff}</p>
                <p className="text-xs text-slate-500">Staff Members</p>
              </CardContent>
            </Card>
          </div>

          {tcLogsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
            </div>
          ) : tcLogs.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Clock className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500">No time logs for this month.</p>
                <p className="text-sm text-slate-400 mt-1">Run a ThoroughCare sync from the Dashboard to pull time log data.</p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-slate-50/80">
                      <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Date</th>
                      <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Staff Member</th>
                      <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Role</th>
                      <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Program</th>
                      <th className="text-left py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Department</th>
                      <th className="text-right py-2.5 px-3 font-medium text-slate-500 text-xs uppercase tracking-wider">Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tcLogs.map((log) => {
                      const color = STAFF_COLORS[Math.abs(log.staffName.split("").reduce((h, c) => c.charCodeAt(0) + ((h << 5) - h), 0)) % STAFF_COLORS.length];
                      return (
                        <tr key={log.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                          <td className="py-2.5 px-3 text-slate-600">
                            {new Date(log.logDate + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0" style={{ backgroundColor: color }}>
                                {getInitials(log.staffName)}
                              </div>
                              <span className="text-sm font-medium text-slate-800">{log.staffName}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 text-xs">{log.staffRole || "—"}</td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-medium">{log.programType}</span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-500 text-xs">{log.department || "—"}</td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-700 font-medium">{log.minutes}m</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {tcLogsMeta.totalPages > 1 && (
                <div className="flex items-center justify-between pt-1">
                  <p className="text-xs text-slate-400">
                    Showing {((tcLogsMeta.currentPage - 1) * 50) + 1}–{Math.min(tcLogsMeta.currentPage * 50, tcLogsMeta.totalCount)} of {tcLogsMeta.totalCount.toLocaleString()}
                  </p>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setTcPage(p => Math.max(1, p - 1))} disabled={tcPage === 1} className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 disabled:opacity-30">
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs text-slate-500 px-2">Page {tcLogsMeta.currentPage} of {tcLogsMeta.totalPages}</span>
                    <button onClick={() => setTcPage(p => Math.min(tcLogsMeta.totalPages, p + 1))} disabled={tcPage === tcLogsMeta.totalPages} className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 disabled:opacity-30">
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
