import { useState, useEffect, Fragment, useRef, useCallback } from "react";
import lynkHealthLogo from "@assets/LOGO-Lynk_Health_1749182161866.png";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLocation, Link } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { adminFetch, getAdminUser, clearAdminAuth, getAdminToken } from "@/lib/admin-auth";
import { ProfileDropdown } from "@/components/ProfileDropdown";
import { VoiceProvider, VoicePanel } from "@/components/voice";
import {
  LayoutDashboard,
  Heart,
  Brain,
  Monitor,
  ClipboardCheck,
  FileText,
  Mail,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Building2,
  Menu,
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Activity,
  Stethoscope,
  Shield,
  Zap,
  Mic,
  HeartPulse,
} from "lucide-react";
import type { ProgramSnapshot, Practice, ContactInquiry, RevenueSnapshot, RevenueByCode, CptBillingCode } from "@shared/schema";
import { ComposableMap, Geographies, Geography, ZoomableGroup, Marker } from "react-simple-maps";
import { DollarSign, TrendingUp, Receipt, Pencil, Check, Trash2, Plus, ChevronDown, ChevronUp, Download, BarChart3, FileCheck, Eye, Clock, CircleCheck, CircleX, Users, Upload, FileSpreadsheet, ArrowUpDown, AlertTriangle, UserCog, Info, Settings, Flag, CalendarDays, Phone, PlusCircle, Star, Hospital, ShieldAlert, Timer, UserCheck, TrendingDown, Globe, MapPin, Map as MapIcon, BookUser, Code2, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import UserManagement from "@/pages/clinical/users";
import { ClinicProfileDetail } from "@/pages/clinical/clinic-profile";
import ClinicalAdminReports from "@/pages/clinical/admin-reports";
import PopulationHealth from "@/pages/clinical/population-health";
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import CallsPage from "./calls";
import TimeTrackingPage from "./time-tracking";
import TimeGapsPage from "./time-gaps";
import AdminCalendar from "./admin-calendar";
import ClinicalPatientChart from "@/pages/clinical/patient-chart";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search } from "lucide-react";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTH_NAMES: Record<string, string> = {
  JAN: "January", FEB: "February", MAR: "March", APR: "April",
  MAY: "May", JUN: "June", JUL: "July", AUG: "August",
  SEP: "September", OCT: "October", NOV: "November", DEC: "December",
};

function PracticePatientList({ practiceId, onOpenChart }: { practiceId?: number; onOpenChart?: (patientId: number) => void }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [statusTab, setStatusTab] = useState<string>("all");
  const [unenrolledReasonFilter, setUnenrolledReasonFilter] = useState<string | null>(null);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showReassign, setShowReassign] = useState(false);
  const [reassignName, setReassignName] = useState("");
  const [reassigning, setReassigning] = useState(false);
  const queryClient = useQueryClient();
  const limit = 20;

  const { data: locationsData } = useQuery({
    queryKey: ["/api/admin/practices", practiceId, "locations"],
    queryFn: async () => {
      if (!practiceId) return null;
      const res = await adminFetch(`/api/admin/practices/${practiceId}/locations`);
      return res.json();
    },
    enabled: !!practiceId,
  });
  const locations: string[] = locationsData?.locations || [];

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const { data, isLoading } = useQuery({
    queryKey: ["/api/admin/practices", practiceId, "patients", debouncedSearch, page, statusTab, unenrolledReasonFilter, selectedDept],
    queryFn: async () => {
      if (!practiceId) return null;
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (statusTab && statusTab !== "all") params.set("status", statusTab);
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (statusTab === "unenrolled" && unenrolledReasonFilter) params.set("unenrolledReason", unenrolledReasonFilter);
      if (selectedDept) params.set("department", selectedDept);
      const res = await adminFetch(`/api/admin/practices/${practiceId}/patients?${params}`);
      return res.json();
    },
    enabled: !!practiceId,
  });

  if (!practiceId) return null;

  const patientsList = data?.patients || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / limit);
  const statusCounts: Record<string, number> = data?.statusCounts || {};
  const allCount = Object.values(statusCounts).reduce((a: number, b: number) => a + (b as number), 0);

  const handleTabChange = (tab: string) => {
    setStatusTab(tab);
    setUnenrolledReasonFilter(null);
    setPage(1);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === patientsList.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(patientsList.map((p: any) => p.id)));
    }
  };

  const handleBulkReassign = async () => {
    if (!reassignName.trim() || selectedIds.size === 0) return;
    setReassigning(true);
    try {
      const res = await adminFetch(`/api/admin/practices/${practiceId}/patients/bulk-reassign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientIds: Array.from(selectedIds), careManagerName: reassignName.trim() }),
      });
      const result = await res.json();
      if (result.success) {
        setSelectedIds(new Set());
        setShowReassign(false);
        setReassignName("");
        queryClient.invalidateQueries({ queryKey: ["/api/admin/practices", practiceId, "patients"] });
        alert(`Successfully reassigned ${result.updated} patient(s) to ${reassignName.trim()}`);
      } else {
        alert(result.message || "Failed to reassign patients");
      }
    } catch (e) {
      alert("Failed to reassign patients. Please try again.");
    }
    setReassigning(false);
  };

  const ehrSourceBadge = (source: string | null) => {
    if (source === "athenaone") return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200">AthenaOne</span>;
    if (source === "thoroughcare") return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">ThoroughCare</span>;
    return <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-50 text-slate-500 border border-slate-200">Manual</span>;
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-headline font-bold flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600" /> Patient Roster
          </CardTitle>
          {selectedIds.size > 0 && (
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setShowReassign(true)}>
              <UserCog className="w-3 h-3" /> Reassign ({selectedIds.size})
            </Button>
          )}
        </div>
        {showReassign && (
          <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <p className="text-sm font-medium mb-2">Reassign {selectedIds.size} patient(s) to:</p>
            <div className="flex gap-2">
              <Input
                placeholder="Care Manager name..."
                value={reassignName}
                onChange={(e) => setReassignName(e.target.value)}
                className="h-8 text-sm flex-1"
              />
              <Button size="sm" className="h-8 bg-blue-600 hover:bg-blue-700 text-white" onClick={handleBulkReassign} disabled={reassigning || !reassignName.trim()}>
                {reassigning ? <Loader2 className="w-3 h-3 animate-spin" /> : "Reassign"}
              </Button>
              <Button size="sm" variant="ghost" className="h-8" onClick={() => { setShowReassign(false); setReassignName(""); }}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        <div className="flex items-center gap-1 mt-2 bg-surface-container-low rounded-xl p-1">
          {[
            { value: "all", label: "All Patients" },
            { value: "active", label: "Active" },
            { value: "not_enrolled", label: "Not Enrolled" },
            { value: "inactive", label: "Patient Hold" },
            { value: "unenrolled", label: "Inactive" },
          ].map(tab => {
            const NOT_ENROLLED_VALS = ["eligible", "declined", "considering", "revoked", "failed_contact"];
            const count = tab.value === "all" ? allCount : tab.value === "not_enrolled"
              ? NOT_ENROLLED_VALS.reduce((s, v) => s + (statusCounts[v] || 0), 0)
              : (statusCounts[tab.value] || 0);
            return (
              <button
                key={tab.value}
                onClick={() => handleTabChange(tab.value)}
                className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${statusTab === tab.value ? "bg-white text-primary shadow-sm" : "text-on-surface-variant hover:text-slate-700"}`}
              >
                {tab.label} <span className="ml-1 text-xs text-slate-400">({count})</span>
              </button>
            );
          })}
        </div>
        {statusTab === "unenrolled" && (
          <div className="flex gap-2 mt-2 flex-wrap">
            {[
              { value: null, label: "All" },
              { value: "financial_concerns", label: "Financial Concerns" },
              { value: "not_interested", label: "No Longer Interested" },
              { value: "graduated", label: "Graduated" },
              { value: "enrolled_elsewhere", label: "Enrolled Elsewhere" },
              { value: "insurance_change", label: "Insurance Change" },
              { value: "poor_engagement", label: "Poor Engagement" },
              { value: "deceased", label: "Deceased" },
              { value: "contract_terminated", label: "Contract Terminated" },
            ].map(r => (
              <button
                key={r.label}
                onClick={() => { setUnenrolledReasonFilter(r.value); setPage(1); }}
                className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors ${unenrolledReasonFilter === r.value ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
        {locations.length > 0 && (
          <div className="mt-2">
            <div className="flex items-center gap-1 mb-1">
              <MapPin className="w-3 h-3 text-slate-400" />
              <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">Location</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => { setSelectedDept(null); setPage(1); }}
                className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors ${!selectedDept ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
              >
                All Locations
              </button>
              {locations.map(loc => (
                <button
                  key={loc}
                  onClick={() => { setSelectedDept(selectedDept === loc ? null : loc); setPage(1); }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-full transition-colors ${selectedDept === loc ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search by name or MRN..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 h-9 text-sm rounded-xl bg-surface-container-low border-0 focus-visible:ring-2 focus-visible:ring-primary/20"
          />
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
          </div>
        ) : patientsList.length === 0 ? (
          <div className="text-center py-8">
            <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">{debouncedSearch ? "No patients match your search." : `No ${statusTab} patients.`}</p>
            {statusTab === "active" && !debouncedSearch && <p className="text-xs text-slate-400 mt-1">Run a ThoroughCare or AthenaOne sync to pull patient records.</p>}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-surface-container-low/50">
                    <th className="py-2 px-2 w-8">
                      <input type="checkbox" checked={selectedIds.size === patientsList.length && patientsList.length > 0} onChange={toggleAll} className="rounded border-slate-300" />
                    </th>
                    <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Name</th>
                    <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">DOB</th>
                    <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Gender</th>
                    <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">MRN</th>
                    <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Care Manager</th>
                    <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {patientsList.map((p: any) => (
                    <tr key={p.id} className={`hover:bg-surface-container-low transition-colors ${selectedIds.has(p.id) ? "bg-blue-50/50" : ""}`}>
                      <td className="py-2 px-2">
                        <input type="checkbox" checked={selectedIds.has(p.id)} onChange={() => toggleSelect(p.id)} className="rounded border-slate-300" />
                      </td>
                      <td className="py-2 px-3">
                        <button
                          className="font-bold font-headline text-blue-700 hover:underline text-left"
                          onClick={() => onOpenChart?.(p.id)}
                        >
                          {p.lastName}, {p.firstName}
                        </button>
                      </td>
                      <td className="py-2 px-3 text-slate-600">{p.dateOfBirth || "—"}</td>
                      <td className="py-2 px-3 text-slate-600 capitalize">{p.gender || "—"}</td>
                      <td className="py-2 px-3 text-slate-600">{p.mrn || "—"}</td>
                      <td className="py-2 px-3 text-slate-600 text-xs">{p.careManagerName || "—"}</td>
                      <td className="py-2 px-3">{ehrSourceBadge(p.ehrSource)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-3 pt-3 border-t">
                <p className="text-xs text-slate-500">Page {page} of {totalPages}</p>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1} className="h-7 px-2 text-xs">
                    <ChevronLeft className="w-3 h-3" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages} className="h-7 px-2 text-xs">
                    <ChevronRight className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

type DynEnrollment = { practiceId: number; programType: string; enrolled: number; inactive: number };

interface DrilldownTarget {
  programType: string;
  programLabel: string;
  metric: string;
  metricLabel: string;
  month: string;
  year: number;
  practiceIds: string;
}

function DrilldownPatientOverlay({ patientId, onBack }: { practiceId: number; patientId: number; onBack: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-white flex flex-col">
      <div className="flex-1 overflow-y-auto">
        <div className="p-6">
          <VoiceProvider>
            <ClinicalPatientChart patientId={patientId} onBack={onBack} canEditOverride={true} />
            <VoicePanel />
          </VoiceProvider>
        </div>
      </div>
    </div>
  );
}

function DrilldownModal({ target, onClose, onOpenAdminChart }: { target: DrilldownTarget; onClose: () => void; onOpenAdminChart: (patientId: number, practiceId: number) => void }) {
  const [search, setSearch] = useState("");
  const [sortCol, setSortCol] = useState<string>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [prnTab, setPrnTab] = useState<"needs_contact" | "prn">("needs_contact");

  const MONTH_NAMES_LOCAL: Record<string, string> = {
    JAN: "January", FEB: "February", MAR: "March", APR: "April",
    MAY: "May", JUN: "June", JUL: "July", AUG: "August",
    SEP: "September", OCT: "October", NOV: "November", DEC: "December",
  };

  const { data, isLoading, isError } = useQuery({
    queryKey: ["/api/admin/dashboard/drilldown", target.programType, target.metric, target.month, target.year, target.practiceIds],
    queryFn: async () => {
      const params = new URLSearchParams({
        programType: target.programType,
        metric: target.metric,
        month: target.month,
        year: String(target.year),
        practiceIds: target.practiceIds,
      });
      const res = await adminFetch(`/api/admin/dashboard/drilldown?${params}`);
      return res.json();
    },
    staleTime: 30000,
  });

  const allPatients: any[] = data?.patients ?? [];
  const isMinMetric = target.metric.startsWith("mins") || target.metric === "enrolled";

  const toggleSort = (col: string) => {
    if (sortCol === col) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  const SortIcon = ({ col }: { col: string }) => {
    if (sortCol !== col) return <span className="ml-1 text-slate-300">↕</span>;
    return <span className="ml-1 text-blue-500">{sortDir === "asc" ? "↑" : "↓"}</span>;
  };

  const thClass = "py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant cursor-pointer select-none hover:text-slate-900 whitespace-nowrap";

  const isZeroMins = target.metric === "mins0";
  const prnPatients = isZeroMins ? allPatients.filter(p => p.isPrn) : [];
  const needsContactPatients = isZeroMins ? allPatients.filter(p => !p.isPrn) : allPatients;
  const tabSource = isZeroMins ? (prnTab === "prn" ? prnPatients : needsContactPatients) : allPatients;

  const filtered = search.trim()
    ? tabSource.filter(p => {
        const q = search.toLowerCase();
        return (`${p.firstName} ${p.lastName}`).toLowerCase().includes(q)
          || (p.mrn || "").toLowerCase().includes(q)
          || (p.practiceName || "").toLowerCase().includes(q);
      })
    : tabSource;

  const sorted = [...filtered].sort((a, b) => {
    let aVal: any, bVal: any;
    switch (sortCol) {
      case "name": aVal = `${a.lastName} ${a.firstName}`.toLowerCase(); bVal = `${b.lastName} ${b.firstName}`.toLowerCase(); break;
      case "dob": aVal = a.dateOfBirth || ""; bVal = b.dateOfBirth || ""; break;
      case "mrn": aVal = a.mrn || ""; bVal = b.mrn || ""; break;
      case "practice": aVal = (a.practiceName || "").toLowerCase(); bVal = (b.practiceName || "").toLowerCase(); break;
      case "mins": aVal = a.totalMins ?? 0; bVal = b.totalMins ?? 0; break;
      case "inactive": aVal = a.inactiveAt || ""; bVal = b.inactiveAt || ""; break;
      case "prnSince": aVal = a.prnSince || ""; bVal = b.prnSince || ""; break;
      case "enrolledAt": aVal = a.enrolledAt || ""; bVal = b.enrolledAt || ""; break;
      default: aVal = ""; bVal = "";
    }
    if (aVal < bVal) return sortDir === "asc" ? -1 : 1;
    if (aVal > bVal) return sortDir === "asc" ? 1 : -1;
    return 0;
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base">
            {target.programLabel} — {target.metricLabel}
            <span className="text-slate-500 font-normal ml-2 text-sm">
              ({MONTH_NAMES_LOCAL[target.month]} {target.year})
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Patient list for {target.programLabel} {target.metricLabel} in {MONTH_NAMES_LOCAL[target.month]} {target.year}
          </DialogDescription>
        </DialogHeader>
        {isZeroMins && !isLoading && (
          <div className="flex border-b mb-1">
            <button
              onClick={() => { setPrnTab("needs_contact"); setSearch(""); }}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${prnTab === "needs_contact" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
            >
              Needs Contact
              <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${prnTab === "needs_contact" ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}>
                {needsContactPatients.length}
              </span>
            </button>
            <button
              onClick={() => { setPrnTab("prn"); setSearch(""); }}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${prnTab === "prn" ? "border-amber-600 text-amber-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
            >
              PRN
              <span className={`ml-1.5 text-xs px-1.5 py-0.5 rounded-full ${prnTab === "prn" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                {prnPatients.length}
              </span>
            </button>
          </div>
        )}
        <div className="flex items-center gap-2 mb-3 mt-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-8 h-9 rounded-xl bg-surface-container-low border-0 focus-visible:ring-2 focus-visible:ring-primary/20"
              placeholder="Search by name, MRN, or practice…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!isLoading && (
            <span className="text-sm text-slate-500 whitespace-nowrap">
              {sorted.length.toLocaleString()} patient{sorted.length !== 1 ? "s" : ""}
            </span>
          )}
        </div>
        <div className="overflow-y-auto flex-1">
          {isLoading ? (
            <div className="flex items-center justify-center py-12 gap-2 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Loading patients…</span>
            </div>
          ) : isError ? (
            <div className="text-center py-12 text-red-500">Failed to load patients.</div>
          ) : sorted.length === 0 ? (
            <div className="text-center py-12 text-slate-400">No patients found.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface-container-low/80">
                <tr>
                  <th className={`text-left ${thClass}`} onClick={() => toggleSort("name")}>
                    Patient <SortIcon col="name" />
                  </th>
                  <th className={`text-left ${thClass}`} onClick={() => toggleSort("dob")}>
                    DOB <SortIcon col="dob" />
                  </th>
                  <th className={`text-left ${thClass}`} onClick={() => toggleSort("mrn")}>
                    MRN <SortIcon col="mrn" />
                  </th>
                  <th className={`text-left ${thClass}`} onClick={() => toggleSort("practice")}>
                    Practice <SortIcon col="practice" />
                  </th>
                  {(isZeroMins || target.metric === "enrolled") && (
                    <th className={`text-left ${thClass}`} onClick={() => toggleSort("enrolledAt")}>
                      Enrolled <SortIcon col="enrolledAt" />
                    </th>
                  )}
                  {isMinMetric && !isZeroMins && (
                    <th className={`text-right ${thClass}`} onClick={() => toggleSort("mins")}>
                      Mins This Month <SortIcon col="mins" />
                    </th>
                  )}
                  {isZeroMins && prnTab === "prn" && (
                    <>
                      <th className={`text-left ${thClass}`} onClick={() => toggleSort("prnSince")}>
                        PRN Since <SortIcon col="prnSince" />
                      </th>
                      <th className={`text-left ${thClass}`}>
                        Reason
                      </th>
                    </>
                  )}
                  {target.metric === "inactive" && (
                    <th className={`text-left ${thClass}`} onClick={() => toggleSort("inactive")}>
                      Inactive Since <SortIcon col="inactive" />
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {sorted.map((p: any) => (
                  <tr key={p.id} className="hover:bg-surface-container-low transition-colors">
                    <td className="py-2 px-3 font-medium">
                      <button
                        onClick={() => { onOpenAdminChart(p.id, p.practiceId); onClose(); }}
                        className="font-bold font-headline text-blue-600 hover:underline text-left"
                      >
                        {p.firstName} {p.lastName}
                      </button>
                    </td>
                    <td className="py-2 px-3 text-slate-600">{p.dateOfBirth || "—"}</td>
                    <td className="py-2 px-3 text-slate-600">{p.mrn || "—"}</td>
                    <td className="py-2 px-3 text-slate-500 text-xs">{p.practiceName}</td>
                    {(isZeroMins || target.metric === "enrolled") && (
                      <td className="py-2 px-3 text-slate-500 text-xs whitespace-nowrap">
                        {p.enrolledAt ? new Date(p.enrolledAt).toLocaleDateString() : "—"}
                      </td>
                    )}
                    {isMinMetric && !isZeroMins && (
                      <td className="py-2 px-3 text-right font-medium">
                        <span className={p.totalMins >= 20 ? "text-green-600" : p.totalMins > 0 ? "text-orange-500" : "text-red-500"}>
                          {p.totalMins}
                        </span>
                      </td>
                    )}
                    {isZeroMins && prnTab === "prn" && (
                      <>
                        <td className="py-2 px-3 text-slate-500 text-xs whitespace-nowrap">
                          {p.prnSince ? new Date(p.prnSince).toLocaleDateString() : "—"}
                        </td>
                        <td className="py-2 px-3 text-slate-500 text-xs max-w-[200px] truncate" title={p.prnReason || ""}>
                          {p.prnReason || "—"}
                        </td>
                      </>
                    )}
                    {target.metric === "inactive" && (
                      <td className="py-2 px-3 text-slate-500 text-xs">
                        {p.inactiveAt ? new Date(p.inactiveAt).toLocaleDateString() : "—"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ProgramCard({ title, icon: Icon, programType, snapshots, color, dynamicEnrollments, filteredPracticeIds, onDrilldown }: {
  title: string;
  icon: any;
  programType: string;
  snapshots: ProgramSnapshot[];
  color: string;
  dynamicEnrollments?: DynEnrollment[];
  filteredPracticeIds?: Set<number>;
  onDrilldown?: (metric: string, metricLabel: string) => void;
}) {
  const data = snapshots.filter((s) => s.programType === programType);
  const totals = data.reduce(
    (acc, s) => {
      acc.patientsEnrolled += s.patientsEnrolled || 0;
      acc.notEnrolled += s.notEnrolled || 0;
      acc.inactive += s.inactive || 0;
      acc.mins0 += s.mins0 || 0;
      acc.mins60Plus += s.mins60Plus || 0;
      acc.mins40to59 += s.mins40to59 || 0;
      acc.mins30to59 += s.mins30to59 || 0;
      acc.mins20to39 += s.mins20to39 || 0;
      acc.mins20Plus += s.mins20Plus || 0;
      acc.mins15to19 += s.mins15to19 || 0;
      acc.mins10to19 += s.mins10to19 || 0;
      acc.mins10to14 += s.mins10to14 || 0;
      acc.mins5to9 += s.mins5to9 || 0;
      acc.mins1to9 += s.mins1to9 || 0;
      acc.mins1to4 += s.mins1to4 || 0;
      acc.mins1to29 += s.mins1to29 || 0;
      acc.patientsWithDevices += s.patientsWithDevices || 0;
      acc.patientsTakingReadings += s.patientsTakingReadings || 0;
      acc.qualifiedSuppliedDevice += s.qualifiedSuppliedDevice || 0;
      acc.dueForVisit += s.dueForVisit || 0;
      acc.inProgress += s.inProgress || 0;
      acc.hraSent += s.hraSent || 0;
      acc.hraReceived += s.hraReceived || 0;
      acc.readyToFinalize += s.readyToFinalize || 0;
      acc.unknownDates += s.unknownDates || 0;
      acc.mins40Plus += s.mins40Plus || 0;
      return acc;
    },
    {
      patientsEnrolled: 0, notEnrolled: 0, inactive: 0, mins0: 0,
      mins60Plus: 0, mins40to59: 0, mins30to59: 0, mins20to39: 0, mins20Plus: 0,
      mins15to19: 0, mins10to19: 0, mins10to14: 0, mins5to9: 0,
      mins1to9: 0, mins1to4: 0, mins1to29: 0,
      patientsWithDevices: 0, patientsTakingReadings: 0, qualifiedSuppliedDevice: 0,
      dueForVisit: 0, inProgress: 0, hraSent: 0, hraReceived: 0,
      readyToFinalize: 0, unknownDates: 0, mins40Plus: 0,
    }
  );

  if (dynamicEnrollments) {
    const dynRows = dynamicEnrollments.filter(
      (d: any) => d.programType === programType && (!filteredPracticeIds || filteredPracticeIds.has(d.practiceId))
    );
    const sum = (field: string) => dynRows.reduce((s: number, d: any) => s + (d[field] || 0), 0);
    totals.patientsEnrolled = sum("enrolled");
    totals.inactive        = sum("inactive");
    totals.mins0           = sum("mins0");
    totals.notEnrolled     = sum("notEnrolled");
    totals.mins60Plus      = sum("mins60Plus");
    totals.mins40Plus      = sum("mins40Plus");
    totals.mins40to59      = sum("mins40to59");
    totals.mins30to59      = sum("mins30to59");
    totals.mins20to39      = sum("mins20to39");
    totals.mins20Plus      = sum("mins20Plus");
    totals.mins15to19      = sum("mins15to19");
    totals.mins10to19      = sum("mins10to19");
    totals.mins10to14      = sum("mins10to14");
    totals.mins5to9        = sum("mins5to9");
    totals.mins1to9        = sum("mins1to9");
    totals.mins1to4        = sum("mins1to4");
    totals.mins1to29       = sum("mins1to29");
  }

  const getColumns = () => {
    switch (programType) {
      case "CCM":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Active Patients", value: totals.mins60Plus + totals.mins40to59 + totals.mins20to39 + totals.mins10to19 + totals.mins1to9, color: "text-blue-600" },
          { label: "60+ Mins", value: totals.mins60Plus, color: "text-green-600", metric: "mins60Plus" },
          { label: "40-59 Mins", value: totals.mins40to59, color: "text-green-600", metric: "mins40to59" },
          { label: "20-39 Mins", value: totals.mins20to39, color: "text-yellow-600", metric: "mins20to39" },
          { label: "10-19 Mins", value: totals.mins10to19, color: "text-orange-500", metric: "mins10to19" },
          { label: "1-9 Mins", value: totals.mins1to9, color: "text-red-500", metric: "mins1to9" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
          { label: "Not Enrolled", value: totals.notEnrolled, metric: "notEnrolled" },
        ];
      case "PCM":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Active Patients", value: totals.mins60Plus + totals.mins30to59 + totals.mins1to29, color: "text-blue-600" },
          { label: "60+ Mins", value: totals.mins60Plus, color: "text-green-600", metric: "mins60Plus" },
          { label: "30-59 Mins", value: totals.mins30to59, color: "text-yellow-600", metric: "mins30to59" },
          { label: "1-29 Mins", value: totals.mins1to29, color: "text-orange-500", metric: "mins1to29" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
          { label: "Not Enrolled", value: totals.notEnrolled, metric: "notEnrolled" },
        ];
      case "AWV":
        return [
          { label: "Due for Visit", value: totals.dueForVisit, highlight: true },
          { label: "In Progress", value: totals.inProgress, color: "text-yellow-600" },
          { label: "HRA Sent", value: totals.hraSent, color: "text-blue-600" },
          { label: "HRA Received", value: totals.hraReceived, color: "text-green-600" },
          { label: "Ready To Finalize", value: totals.readyToFinalize, color: "text-green-600" },
          { label: "Unknown Dates", value: totals.unknownDates },
        ];
      case "BHI":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Active Patients", value: totals.mins20Plus + totals.mins15to19 + totals.mins10to14 + totals.mins5to9 + totals.mins1to4, color: "text-blue-600" },
          { label: "20+ Mins", value: totals.mins20Plus, color: "text-green-600", metric: "mins20Plus" },
          { label: "15-19 Mins", value: totals.mins15to19, color: "text-green-600", metric: "mins15to19" },
          { label: "10-14 Mins", value: totals.mins10to14, color: "text-yellow-600", metric: "mins10to14" },
          { label: "5-9 Mins", value: totals.mins5to9, color: "text-orange-500", metric: "mins5to9" },
          { label: "1-4 Mins", value: totals.mins1to4, color: "text-red-500", metric: "mins1to4" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
          { label: "Not Enrolled", value: totals.notEnrolled, metric: "notEnrolled" },
        ];
      case "RPM":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Active Patients", value: totals.mins40Plus + totals.mins20to39 + totals.mins10to19 + totals.mins1to9, color: "text-blue-600" },
          { label: "With Devices", value: totals.patientsWithDevices },
          { label: "Taking Readings", value: totals.patientsTakingReadings },
          { label: "Qualified Device", value: totals.qualifiedSuppliedDevice },
          { label: "40+ Mins", value: totals.mins40Plus, color: "text-green-600", metric: "mins40Plus" },
          { label: "20-39 Mins", value: totals.mins20to39, color: "text-yellow-600", metric: "mins20to39" },
          { label: "10-19 Mins", value: totals.mins10to19, color: "text-orange-500", metric: "mins10to19" },
          { label: "1-9 Mins", value: totals.mins1to9, color: "text-red-500", metric: "mins1to9" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
          { label: "Not Enrolled", value: totals.notEnrolled, metric: "notEnrolled" },
        ];
      case "RTM":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Active Patients", value: totals.mins40Plus + totals.mins20to39 + totals.mins10to19 + totals.mins1to9, color: "text-blue-600" },
          { label: "40+ Mins", value: totals.mins40Plus, color: "text-green-600", metric: "mins40Plus" },
          { label: "20-39 Mins", value: totals.mins20to39, color: "text-yellow-600", metric: "mins20to39" },
          { label: "10-19 Mins", value: totals.mins10to19, color: "text-orange-500", metric: "mins10to19" },
          { label: "1-9 Mins", value: totals.mins1to9, color: "text-red-500", metric: "mins1to9" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
        ];
      case "APCM":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Active Patients", value: totals.mins60Plus + totals.mins40to59 + totals.mins20to39 + totals.mins10to19 + totals.mins1to9, color: "text-blue-600" },
          { label: "60+ Mins", value: totals.mins60Plus, color: "text-green-600", metric: "mins60Plus" },
          { label: "40-59 Mins", value: totals.mins40to59, color: "text-green-600", metric: "mins40to59" },
          { label: "20-39 Mins", value: totals.mins20to39, color: "text-yellow-600", metric: "mins20to39" },
          { label: "10-19 Mins", value: totals.mins10to19, color: "text-orange-500", metric: "mins10to19" },
          { label: "1-9 Mins", value: totals.mins1to9, color: "text-red-500", metric: "mins1to9" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
        ];
      case "CCCM":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "60+ Mins", value: totals.mins60Plus, color: "text-green-600", metric: "mins60Plus" },
          { label: "40-59 Mins", value: totals.mins40to59, color: "text-green-600", metric: "mins40to59" },
          { label: "20-39 Mins", value: totals.mins20to39, color: "text-yellow-600", metric: "mins20to39" },
          { label: "10-19 Mins", value: totals.mins10to19, color: "text-orange-500", metric: "mins10to19" },
          { label: "1-9 Mins", value: totals.mins1to9, color: "text-red-500", metric: "mins1to9" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
        ];
      case "CCO":
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "60+ Mins", value: totals.mins60Plus, color: "text-green-600", metric: "mins60Plus" },
          { label: "40-59 Mins", value: totals.mins40to59, color: "text-green-600", metric: "mins40to59" },
          { label: "20-39 Mins", value: totals.mins20to39, color: "text-yellow-600", metric: "mins20to39" },
          { label: "1-9 Mins", value: totals.mins1to9, color: "text-red-500", metric: "mins1to9" },
          { label: "0 Mins", value: totals.mins0, color: "text-red-600", metric: "mins0" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
        ];
      default:
        return [
          { label: "Patients Enrolled", value: totals.patientsEnrolled, highlight: true, metric: "enrolled" },
          { label: "Inactive", value: totals.inactive, metric: "inactive" },
        ];
    }
  };

  const columns = getColumns();

  const hasAnyData = data.length > 0 && (
    totals.patientsEnrolled > 0 || totals.inactive > 0 || totals.notEnrolled > 0 || totals.dueForVisit > 0
  );
  if (!hasAnyData) {
    return null;
  }

  return (
    <Card className="mb-4 ambient-shadow ghost-border">
      <CardHeader className="py-3 px-4">
        <div className="flex items-center gap-2">
          <Icon className={`w-5 h-5 ${color}`} />
          <CardTitle className="text-base font-headline font-bold">{title}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-surface-container-low/50">
                {columns.map((col) => (
                  <th key={col.label} className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-on-surface-variant text-center whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {columns.map((col) => (
                  <td key={col.label} className={`px-3 py-3 text-center text-lg font-bold ${col.color || (col.highlight ? "text-blue-600" : "text-slate-700")}`}>
                    {(col as any).metric && onDrilldown && col.value > 0 ? (
                      <button
                        onClick={() => onDrilldown((col as any).metric, col.label)}
                        className={`hover:underline hover:opacity-75 cursor-pointer transition-opacity ${col.color || (col.highlight ? "text-blue-600" : "text-slate-700")}`}
                        title={`View ${col.label} patients`}
                      >
                        {col.value.toLocaleString()}
                      </button>
                    ) : (
                      col.value.toLocaleString()
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

const PROGRAM_ORDER = ["CCM", "RPM", "BHI", "PCM", "RTM", "APCM", "AWV", "TCM"];
const PROGRAM_COLORS: Record<string, string> = {
  CCM: "bg-blue-50 text-blue-700 border-blue-200",
  RPM: "bg-emerald-50 text-emerald-700 border-emerald-200",
  BHI: "bg-purple-50 text-purple-700 border-purple-200",
  PCM: "bg-amber-50 text-amber-700 border-amber-200",
  RTM: "bg-teal-50 text-teal-700 border-teal-200",
  APCM: "bg-indigo-50 text-indigo-700 border-indigo-200",
  AWV: "bg-rose-50 text-rose-700 border-rose-200",
  TCM: "bg-orange-50 text-orange-700 border-orange-200",
};

function PracticeDetailView({ practice, onBack, onStatusChange, currentMonth, currentYear, lynkPracticeId }: { practice: any; onBack: () => void; onStatusChange?: (updatedPractice: any) => void; currentMonth: string; currentYear: number; lynkPracticeId: number | null }) {
  const PROGRAMS = ["CCM", "RPM", "BHI", "PCM", "RTM", "APCM", "AWV", "TCM"];
  const MONTHS_LIST = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const MONTH_DISPLAY: Record<string, string> = {
    JAN: "January", FEB: "February", MAR: "March", APR: "April",
    MAY: "May", JUN: "June", JUL: "July", AUG: "August",
    SEP: "September", OCT: "October", NOV: "November", DEC: "December"
  };
  const FTE_HOURS = 160;
  const now = new Date();
  const [rateProgram, setRateProgram] = useState("CCM");
  const [rateYear, setRateYear] = useState(now.getFullYear());
  const [allRates, setAllRates] = useState<any[]>([]);
  const [ratesLoading, setRatesLoading] = useState(true);
  const [editingRateId, setEditingRateId] = useState<number | null>(null);
  const [editRateValue, setEditRateValue] = useState("");
  const [savingRate, setSavingRate] = useState(false);
  const [staffMonth, setStaffMonth] = useState(currentMonth);
  const [staffYear, setStaffYear] = useState(currentYear);
  const [expandedStaffId, setExpandedStaffId] = useState<string | null>(null);
  const [billingMode, setBillingMode] = useState<string>(practice.billingMode || "allowable_claim_rate");
  const [claimRateTier, setClaimRateTier] = useState<number>(practice.claimRateTier || 60);
  const [savingBillingSettings, setSavingBillingSettings] = useState(false);
  const [eraRates, setEraRates] = useState<Record<string, number>>({});
  const [eraRatesLoading, setEraRatesLoading] = useState(false);
  const [athenaPracticeId, setAthenaPracticeId] = useState<string>(practice.athenaPracticeId || "");
  const [savingAthenaConfig, setSavingAthenaConfig] = useState(false);
  const [testingAthena, setTestingAthena] = useState(false);
  const [athenaTestResult, setAthenaTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [syncingAthena, setSyncingAthena] = useState(false);
  const [athenaSyncResult, setAthenaSyncResult] = useState<any>(null);
  const [patientChartId, setPatientChartId] = useState<number | null>(null);
  const [localStatus, setLocalStatus] = useState<string>(practice.status || "active");
  const [togglingStatus, setTogglingStatus] = useState(false);
  const { toast } = useToast();

  const toggleStatus = async () => {
    const newStatus = localStatus === "active" ? "inactive" : "active";
    setTogglingStatus(true);
    try {
      const res = await adminFetch(`/api/admin/practices/${practice.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (data.success) {
        setLocalStatus(newStatus);
        onStatusChange?.(data.practice);
        toast({ title: `Practice marked ${newStatus}`, description: `${practice.name} is now ${newStatus}.` });
      } else {
        toast({ title: "Error", description: data.message || "Failed to update status", variant: "destructive" });
      }
    } catch {
      toast({ title: "Error", description: "Failed to update practice status", variant: "destructive" });
    }
    setTogglingStatus(false);
  };

  const loadEraRates = async () => {
    setEraRatesLoading(true);
    try {
      const res = await adminFetch(`/api/admin/practices/${practice.id}/era-rates?year=${rateYear}`);
      const data = await res.json();
      if (data.success) setEraRates(data.rates);
    } catch (e) { console.error(e); }
    setEraRatesLoading(false);
  };

  useEffect(() => {
    if (billingMode === "reimbursed_amount") loadEraRates();
  }, [billingMode, rateYear]);

  const saveBillingSettings = async () => {
    setSavingBillingSettings(true);
    try {
      const res = await adminFetch(`/api/admin/practices/${practice.id}/billing-settings`, {
        method: "PUT",
        body: JSON.stringify({ billingMode, claimRateTier }),
      });
      const data = await res.json();
      if (data.success) {
        if (billingMode === "allowable_claim_rate") {
          loadRates();
        }
      }
    } catch (e) { console.error(e); }
    setSavingBillingSettings(false);
  };

  const saveAthenaConfig = async () => {
    setSavingAthenaConfig(true);
    setAthenaTestResult(null);
    try {
      const res = await adminFetch(`/api/admin/practices/${practice.id}/athena-config`, {
        method: "PUT",
        body: JSON.stringify({ athenaPracticeId: athenaPracticeId || null }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
    } catch (e: any) { console.error(e); }
    setSavingAthenaConfig(false);
  };

  const testAthenaConnection = async () => {
    setTestingAthena(true);
    setAthenaTestResult(null);
    try {
      const res = await adminFetch(`/api/admin/practices/${practice.id}/athena/test`, { method: "POST" });
      const data = await res.json();
      setAthenaTestResult({ success: data.success, message: data.message });
    } catch (e: any) {
      setAthenaTestResult({ success: false, message: e.message || "Connection test failed" });
    }
    setTestingAthena(false);
  };

  const syncAthenaPatients = async () => {
    setSyncingAthena(true);
    setAthenaSyncResult(null);
    try {
      const res = await adminFetch(`/api/admin/practices/${practice.id}/athena/sync`, { method: "POST" });
      const data = await res.json();
      setAthenaSyncResult(data);
    } catch (e: any) {
      setAthenaSyncResult({ success: false, message: e.message || "Sync failed" });
    }
    setSyncingAthena(false);
  };

  const enrollmentQuery = useQuery({
    queryKey: ["/api/admin/new-enrollments", "practice-detail", practice.id, staffMonth, staffYear],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/new-enrollments?month=${staffMonth}&year=${staffYear}&practiceId=${practice.id}`);
      if (!res.ok) throw new Error("Failed to fetch enrollment data");
      return res.json();
    },
  });
  const enrollmentData = enrollmentQuery.data;

  const formatCurrency = (cents: number) => {
    return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const loadRates = async () => {
    setRatesLoading(true);
    try {
      const res = await adminFetch(`/api/admin/invoice-rates/${practice.id}/${rateYear}`);
      const data = await res.json();
      if (data.success) setAllRates(data.rates);
    } catch (e) { console.error(e); }
    setRatesLoading(false);
  };

  useEffect(() => { loadRates(); }, [rateYear, practice.id]);

  const filteredRates = allRates.filter((r: any) => r.program === rateProgram);

  const saveRate = async (rate: any) => {
    setSavingRate(true);
    try {
      const newCents = Math.round(parseFloat(editRateValue) * 100);
      if (isNaN(newCents)) { setSavingRate(false); return; }
      const res = await adminFetch("/api/admin/invoice-rates", {
        method: "PUT",
        body: JSON.stringify({
          practiceId: practice.id,
          cptCode: rate.cptCode,
          program: rate.program,
          description: rate.description,
          claimRateCents: rate.claimRateCents,
          invoiceRateCents: newCents,
          effectiveYear: rateYear,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setAllRates(prev => prev.map((r: any) =>
          r.cptCode === rate.cptCode && r.effectiveYear === rateYear
            ? { ...r, invoiceRateCents: newCents }
            : r
        ));
        setEditingRateId(null);
      }
    } catch (e) { console.error(e); }
    setSavingRate(false);
  };

  let depts: string[] = [];
  try { depts = practice.departments ? JSON.parse(practice.departments) : []; } catch {}

  const isLynkPractice = practice.id === lynkPracticeId;
  const staffingQuery = useQuery({
    queryKey: ["/api/admin/staff-revenue", "practice-detail", practice.id, staffMonth, staffYear],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/staff-revenue?month=${staffMonth}&year=${staffYear}&practiceId=${practice.id}`);
      if (!res.ok) throw new Error("Failed to fetch staffing data");
      return res.json();
    },
  });

  const billingAnalysisQuery = useQuery({
    queryKey: ["/api/admin/staff-billing-analysis", "practice-detail", practice.id, staffMonth, staffYear],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/staff-billing-analysis?month=${staffMonth}&year=${staffYear}&practiceId=${practice.id}`);
      if (!res.ok) throw new Error("Failed to fetch billing analysis");
      return res.json();
    },
  });
  const billingData = billingAnalysisQuery.data?.data;
  const staffBillingMap = new Map<string, any>();
  if (billingData?.staffBilling) {
    for (const sb of billingData.staffBilling) {
      staffBillingMap.set(sb.staffTcId, sb);
    }
  }

  const staffRows = staffingQuery.data?.data || [];
  type DeptBreakdown = { name: string; minutes: number; encounters: number; programs: Record<string, number>; revenueCents: number; claims: number };
  const normalizeStaffName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const staffMap = new Map<string, { id: string; name: string; role: string; totalMinutes: number; logCount: number; programs: Record<string, number>; revenueCents: number; estimatedClaims: number; deptBreakdown: Map<string, DeptBreakdown>; staffTcIds: Set<string> }>();
  for (const r of staffRows) {
    const rawName = r.staffName || "Unknown";
    const cleanName = normalizeStaffName(rawName);
    const key = cleanName.toLowerCase();
    if (!staffMap.has(key)) {
      staffMap.set(key, { id: r.staffTcId || key, name: cleanName, role: r.staffRole || "Unknown", totalMinutes: 0, logCount: 0, programs: {}, revenueCents: 0, estimatedClaims: 0, deptBreakdown: new Map(), staffTcIds: new Set() });
    }
    const entry = staffMap.get(key)!;
    if (r.staffTcId) entry.staffTcIds.add(r.staffTcId);
    const mins = Number(r.totalMinutes) || 0;
    const logs = Number(r.logCount) || 0;
    const rev = Number(r.estimatedRevenueCents) || 0;
    const clms = Number(r.estimatedClaims) || 0;
    entry.totalMinutes += mins;
    entry.logCount += logs;
    entry.revenueCents += rev;
    entry.estimatedClaims += clms;
    entry.programs[r.programType] = (entry.programs[r.programType] || 0) + mins;
    if (isLynkPractice && r.department) {
      const dk = r.department;
      if (!entry.deptBreakdown.has(dk)) entry.deptBreakdown.set(dk, { name: dk, minutes: 0, encounters: 0, programs: {}, revenueCents: 0, claims: 0 });
      const db = entry.deptBreakdown.get(dk)!;
      db.minutes += mins;
      db.encounters += logs;
      db.revenueCents += rev;
      db.claims += clms;
      db.programs[r.programType] = (db.programs[r.programType] || 0) + mins;
    }
  }
  const practiceStaffList = Array.from(staffMap.values()).sort((a, b) => b.revenueCents - a.revenueCents);
  const getStaffBilling = (s: typeof practiceStaffList[0]) => {
    let totalBillable = 0;
    let totalUnbilled = 0;
    let totalBelowThreshold = 0;
    let found = false;
    for (const tcId of Array.from(s.staffTcIds)) {
      const sb = staffBillingMap.get(tcId);
      if (sb) {
        totalBillable += sb.billableMinutes;
        totalUnbilled += sb.unbilledMinutes;
        totalBelowThreshold += (sb.belowThresholdMinutes || 0);
        found = true;
      }
    }
    if (!found) return null;
    return { billableMinutes: totalBillable, unbilledMinutes: totalUnbilled, belowThresholdMinutes: totalBelowThreshold };
  };
  const practiceTotalMinutes = practiceStaffList.reduce((sum, s) => sum + s.totalMinutes, 0);
  const practiceTotalHours = Math.round(practiceTotalMinutes / 60 * 10) / 10;
  const practiceBillableMinutes = practiceStaffList.reduce((sum, s) => {
    const sb = getStaffBilling(s);
    return sum + (sb ? sb.billableMinutes : Math.min(s.estimatedClaims * 20, s.totalMinutes));
  }, 0);
  const practiceBillableHours = Math.round(practiceBillableMinutes / 60 * 10) / 10;
  const practiceUnbilledMinutes = practiceTotalMinutes - practiceBillableMinutes;
  const practiceUnbilledHours = Math.round(practiceUnbilledMinutes / 60 * 10) / 10;
  const practiceBelowThresholdMinutes = practiceStaffList.reduce((sum, s) => {
    const sb = getStaffBilling(s);
    return sum + (sb ? sb.belowThresholdMinutes : 0);
  }, 0);
  const practiceBillablePct = practiceTotalMinutes > 0 ? Math.round((practiceBillableMinutes / practiceTotalMinutes) * 100) : 0;
  const practiceTotalFTE = Math.round(practiceTotalHours / FTE_HOURS * 100) / 100;
  const practiceTotalLogs = practiceStaffList.reduce((sum, s) => sum + s.logCount, 0);
  const practiceTotalRevenue = practiceStaffList.reduce((sum, s) => sum + s.revenueCents, 0);
  const practiceTotalClaims = practiceStaffList.reduce((sum, s) => sum + s.estimatedClaims, 0);
  const practiceProgramTotals: Record<string, number> = {};
  for (const s of practiceStaffList) {
    for (const [prog, mins] of Object.entries(s.programs)) {
      practiceProgramTotals[prog] = (practiceProgramTotals[prog] || 0) + mins;
    }
  }

  const programColors: Record<string, string> = {
    CCM: "bg-blue-50 text-blue-700", BHI: "bg-purple-50 text-purple-700",
    RPM: "bg-emerald-50 text-emerald-700", RTM: "bg-teal-50 text-teal-700",
    PCM: "bg-orange-50 text-orange-700", APCM: "bg-rose-50 text-rose-700",
    AWV: "bg-cyan-50 text-cyan-700", TCM: "bg-amber-50 text-amber-700",
  };

  const [activeTab, setActiveTab] = useState("overview");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onBack} className="text-slate-500 hover:text-slate-700">
            <ChevronLeft className="w-4 h-4 mr-1" /> Back to Practices
          </Button>
          <span className={`px-2 py-0.5 rounded text-xs font-medium ${
            localStatus === "active" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"
          }`}>{localStatus}</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={toggleStatus}
          disabled={togglingStatus}
          className={localStatus === "active"
            ? "text-slate-600 border-slate-300 hover:bg-slate-50"
            : "text-emerald-700 border-emerald-300 hover:bg-emerald-50"}
        >
          {togglingStatus
            ? <><Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> Saving…</>
            : localStatus === "active"
              ? <><CircleX className="w-3.5 h-3.5 mr-1" /> Mark Inactive</>
              : <><CircleCheck className="w-3.5 h-3.5 mr-1" /> Mark Active</>}
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full justify-between border-b rounded-none bg-transparent p-0 h-auto">
          <TabsTrigger value="overview" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-700 data-[state=active]:shadow-none px-4 py-2.5 text-sm">
            <LayoutDashboard className="w-4 h-4 mr-1.5" /> Overview
          </TabsTrigger>
          <TabsTrigger value="staffing" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-700 data-[state=active]:shadow-none px-4 py-2.5 text-sm">
            <Users className="w-4 h-4 mr-1.5" /> Staffing
          </TabsTrigger>
          <TabsTrigger value="patients" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-700 data-[state=active]:shadow-none px-4 py-2.5 text-sm">
            <Heart className="w-4 h-4 mr-1.5" /> Patients
          </TabsTrigger>
          <TabsTrigger value="billing" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-700 data-[state=active]:shadow-none px-4 py-2.5 text-sm">
            <DollarSign className="w-4 h-4 mr-1.5" /> Billing
          </TabsTrigger>
          <TabsTrigger value="integrations" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-700 data-[state=active]:shadow-none px-4 py-2.5 text-sm">
            <Settings className="w-4 h-4 mr-1.5" /> Integrations
          </TabsTrigger>
          <TabsTrigger value="clinic-profile" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-blue-600 data-[state=active]:bg-transparent data-[state=active]:text-blue-700 data-[state=active]:shadow-none px-4 py-2.5 text-sm">
            <Hospital className="w-4 h-4 mr-1.5" /> Clinic Profile
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Practice Snapshot</CardTitle>
                <div className="flex gap-2">
                  <select className="border rounded px-2 py-1 text-xs" value={staffMonth} onChange={(e) => setStaffMonth(e.target.value)}>
                    {MONTHS_LIST.map(m => <option key={m} value={m}>{MONTH_DISPLAY[m]}</option>)}
                  </select>
                  <select className="border rounded px-2 py-1 text-xs" value={staffYear} onChange={(e) => setStaffYear(parseInt(e.target.value))}>
                    {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {staffingQuery.isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              ) : practiceStaffList.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">No data for {MONTH_DISPLAY[staffMonth]} {staffYear}.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
                    <div className="bg-green-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Revenue</p>
                      <p className="text-xl font-bold text-green-700">${(practiceTotalRevenue / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                    </div>
                    <div className="bg-indigo-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Claims</p>
                      <p className="text-xl font-bold text-indigo-700">{practiceTotalClaims.toLocaleString()}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Staff</p>
                      <p className="text-xl font-bold">{practiceStaffList.length}</p>
                    </div>
                    <div className="bg-blue-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Total Hours</p>
                      <p className="text-xl font-bold text-blue-700">{practiceTotalHours.toLocaleString()}</p>
                    </div>
                    <div className="bg-teal-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Encounters</p>
                      <p className="text-xl font-bold text-teal-700">{practiceTotalLogs.toLocaleString()}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(practiceProgramTotals).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                      <span key={prog} className={`px-2 py-1 rounded text-xs font-medium ${programColors[prog] || "bg-slate-50 text-slate-700"}`}>
                        {prog}: {Math.round(mins / 60 * 10) / 10}h
                      </span>
                    ))}
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {enrollmentData && (enrollmentData.totalNewEnrollments > 0 || enrollmentData.deltas?.length > 0) && (
            <Card className="border-blue-200">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    New Enrollments — {MONTH_DISPLAY[staffMonth]} {staffYear}
                  </CardTitle>
                  {enrollmentData.enrollmentSpecialist && (
                    <span className="text-sm font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded">
                      {enrollmentData.enrollmentSpecialist.staffName}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
                  <div className="bg-blue-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-blue-600">New Enrollments</p>
                    <p className="text-2xl font-bold text-blue-700">+{enrollmentData.totalNewEnrollments}</p>
                    <p className="text-[10px] text-blue-500">vs {MONTH_DISPLAY[enrollmentData.previousMonth]} {enrollmentData.previousYear}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-slate-500">Total Enrolled</p>
                    <p className="text-2xl font-bold">{enrollmentData.deltas?.reduce((s: number, d: any) => s + d.currentEnrolled, 0).toLocaleString()}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-slate-500">Programs with Growth</p>
                    <p className="text-2xl font-bold">{enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="staffing" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Staff Performance</CardTitle>
                <div className="flex gap-2">
                  <select className="border rounded px-2 py-1 text-xs" value={staffMonth} onChange={(e) => setStaffMonth(e.target.value)}>
                    {MONTHS_LIST.map(m => <option key={m} value={m}>{MONTH_DISPLAY[m]}</option>)}
                  </select>
                  <select className="border rounded px-2 py-1 text-xs" value={staffYear} onChange={(e) => setStaffYear(parseInt(e.target.value))}>
                    {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {staffingQuery.isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              ) : practiceStaffList.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">No staffing data for {MONTH_DISPLAY[staffMonth]} {staffYear}.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mb-4">
                    <div className="bg-green-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Revenue</p>
                      <p className="text-xl font-bold text-green-700">${(practiceTotalRevenue / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
                    </div>
                    <div className="bg-indigo-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Claims</p>
                      <p className="text-xl font-bold text-indigo-700">{practiceTotalClaims.toLocaleString()}</p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Staff</p>
                      <p className="text-xl font-bold">{practiceStaffList.length}</p>
                    </div>
                    <div className="bg-blue-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Total Hours</p>
                      <p className="text-xl font-bold text-blue-700">{practiceTotalHours.toLocaleString()}</p>
                    </div>
                    <div className="bg-emerald-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Billable Hours</p>
                      <p className="text-xl font-bold text-emerald-700">{practiceBillableHours.toLocaleString()}</p>
                    </div>
                    <div className="bg-amber-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Unbilled</p>
                      <p className="text-xl font-bold text-amber-700">{practiceUnbilledHours.toLocaleString()}</p>
                    </div>
                    <div className="bg-teal-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-slate-500">Encounters</p>
                      <p className="text-xl font-bold text-teal-700">{practiceTotalLogs.toLocaleString()}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {Object.entries(practiceProgramTotals).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                      <span key={prog} className={`px-2 py-1 rounded text-xs font-medium ${programColors[prog] || "bg-slate-50 text-slate-700"}`}>
                        {prog}: {Math.round(mins / 60 * 10) / 10}h
                      </span>
                    ))}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-slate-50">
                          <th className="text-left py-2 px-3 font-medium">Staff Member</th>
                          <th className="text-right py-2 px-3 font-medium">Revenue</th>
                          <th className="text-right py-2 px-3 font-medium">Claims</th>
                          <th className="text-right py-2 px-3 font-medium">Hours</th>
                          <th className="text-right py-2 px-3 font-medium text-emerald-700">Billable</th>
                          <th className="text-right py-2 px-3 font-medium text-amber-700">Unbilled</th>
                          <th className="text-center py-2 px-3 font-medium">Billable %</th>
                          <th className="text-right py-2 px-3 font-medium">Encounters</th>
                          <th className="text-left py-2 px-3 font-medium">Programs</th>
                        </tr>
                      </thead>
                      <tbody>
                        {practiceStaffList.map((s) => {
                          const hrs = Math.round(s.totalMinutes / 60 * 10) / 10;
                          const sb = getStaffBilling(s);
                          const billableMins = sb ? sb.billableMinutes : Math.min(s.estimatedClaims * 20, s.totalMinutes);
                          const billableHrs = Math.round(billableMins / 60 * 10) / 10;
                          const unbilledHrs = Math.round((s.totalMinutes - billableMins) / 60 * 10) / 10;
                          const billablePct = s.totalMinutes > 0 ? Math.round((billableMins / s.totalMinutes) * 100) : 0;
                          const rev = s.revenueCents / 100;
                          const deptBreakdowns = Array.from(s.deptBreakdown.values()).sort((a, b) => b.revenueCents - a.revenueCents);
                          const hasDepts = isLynkPractice && deptBreakdowns.length > 1;
                          const isOpen = expandedStaffId === s.id;
                          return (
                            <Fragment key={s.id}>
                              <tr className={`border-b hover:bg-slate-50 ${hasDepts ? "cursor-pointer" : ""} ${isOpen ? "bg-blue-50/50" : ""}`} onClick={() => hasDepts && setExpandedStaffId(isOpen ? null : s.id)}>
                                <td className="py-2 px-3">
                                  <div className="flex items-center gap-1.5">
                                    {hasDepts ? (
                                      isOpen ? <ChevronUp className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                                    ) : <span className="w-3.5" />}
                                    <span className="font-medium">{s.name}</span>
                                    <span className="text-xs text-slate-400">{s.role}</span>
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right tabular-nums font-medium text-green-700">${rev.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                                <td className="py-2 px-3 text-right tabular-nums">{s.estimatedClaims.toLocaleString()}</td>
                                <td className="py-2 px-3 text-right tabular-nums">{hrs.toLocaleString()}</td>
                                <td className="py-2 px-3 text-right tabular-nums text-emerald-700">{billableHrs.toLocaleString()}</td>
                                <td className="py-2 px-3 text-right tabular-nums text-amber-700">{unbilledHrs.toLocaleString()}</td>
                                <td className="py-2 px-3 text-center">
                                  <div className="flex items-center gap-1.5 justify-center">
                                    <div className="w-12 h-2 bg-slate-200 rounded-full overflow-hidden">
                                      <div className={`h-full rounded-full ${billablePct >= 70 ? "bg-emerald-500" : billablePct >= 50 ? "bg-amber-500" : "bg-red-400"}`} style={{ width: `${Math.min(100, billablePct)}%` }} />
                                    </div>
                                    <span className={`text-xs font-medium ${billablePct >= 70 ? "text-emerald-700" : billablePct >= 50 ? "text-amber-700" : "text-red-600"}`}>{billablePct}%</span>
                                  </div>
                                </td>
                                <td className="py-2 px-3 text-right tabular-nums">{s.logCount.toLocaleString()}</td>
                                <td className="py-2 px-3">
                                  <div className="flex flex-wrap gap-1">
                                    {Object.entries(s.programs).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                                      <span key={prog} className={`px-1.5 py-0.5 rounded text-xs font-medium ${programColors[prog] || "bg-slate-50 text-slate-700"}`}>
                                        {prog}: {Math.round(mins / 60 * 10) / 10}h
                                      </span>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                              {isOpen && deptBreakdowns.map((db, j) => {
                                const dbHrs = Math.round(db.minutes / 60 * 10) / 10;
                                const dbRev = db.revenueCents / 100;
                                const dbBillableMins = Math.min(db.claims * 20, db.minutes);
                                const dbBillableHrs = Math.round(dbBillableMins / 60 * 10) / 10;
                                const dbUnbilledHrs = Math.round((db.minutes - dbBillableMins) / 60 * 10) / 10;
                                const dbBillablePct = db.minutes > 0 ? Math.round((dbBillableMins / db.minutes) * 100) : 0;
                                return (
                                  <tr key={`dept-${j}`} className="border-b bg-slate-50/80">
                                    <td className="py-1.5 px-3 pl-10">
                                      <span className="text-xs text-slate-500 font-medium">{db.name}</span>
                                    </td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-xs text-green-600">${dbRev.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-xs text-slate-600">{db.claims.toLocaleString()}</td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-xs text-slate-600">{dbHrs.toLocaleString()}</td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-xs text-emerald-600">{dbBillableHrs.toLocaleString()}</td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-xs text-amber-600">{dbUnbilledHrs.toLocaleString()}</td>
                                    <td className="py-1.5 px-3 text-center text-xs text-slate-500">{dbBillablePct}%</td>
                                    <td className="py-1.5 px-3 text-right tabular-nums text-xs text-slate-600">{db.encounters.toLocaleString()}</td>
                                    <td className="py-1.5 px-3">
                                      <div className="flex flex-wrap gap-1">
                                        {Object.entries(db.programs).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                                          <span key={prog} className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${programColors[prog] || "bg-slate-50 text-slate-700"}`}>
                                            {prog}: {Math.round(mins / 60 * 10) / 10}h
                                          </span>
                                        ))}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </Fragment>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 font-bold">
                          <td className="py-2 px-3">Total ({practiceStaffList.length} staff)</td>
                          <td className="py-2 px-3 text-right text-green-700">${(practiceTotalRevenue / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                          <td className="py-2 px-3 text-right">{practiceTotalClaims.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right">{practiceTotalHours.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right text-emerald-700">{practiceBillableHours.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right text-amber-700">{practiceUnbilledHours.toLocaleString()}</td>
                          <td className="py-2 px-3 text-center">
                            <span className={`text-xs font-medium ${practiceBillablePct >= 70 ? "text-emerald-700" : practiceBillablePct >= 50 ? "text-amber-700" : "text-red-600"}`}>{practiceBillablePct}%</span>
                          </td>
                          <td className="py-2 px-3 text-right">{practiceTotalLogs.toLocaleString()}</td>
                          <td className="py-2 px-3"></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="patients" className="mt-4 space-y-4">
          {patientChartId !== null ? (
            <VoiceProvider>
              <ClinicalPatientChart patientId={patientChartId!} onBack={() => setPatientChartId(null)} canEditOverride={true} />
              <VoicePanel />
            </VoiceProvider>
          ) : (
            <>
              {enrollmentData && (enrollmentData.totalNewEnrollments > 0 || enrollmentData.deltas?.length > 0) && (
                <Card className="border-blue-200">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base flex items-center gap-2">
                        <Users className="h-4 w-4 text-blue-600" />
                        New Enrollments — {MONTH_DISPLAY[staffMonth]} {staffYear}
                      </CardTitle>
                      {enrollmentData.enrollmentSpecialist && (
                        <span className="text-sm font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded">
                          {enrollmentData.enrollmentSpecialist.staffName}
                        </span>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
                      <div className="bg-blue-50 rounded-lg p-3 text-center">
                        <p className="text-xs text-blue-600">New Enrollments</p>
                        <p className="text-2xl font-bold text-blue-700">+{enrollmentData.totalNewEnrollments}</p>
                        <p className="text-[10px] text-blue-500">vs {MONTH_DISPLAY[enrollmentData.previousMonth]} {enrollmentData.previousYear}</p>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-3 text-center">
                        <p className="text-xs text-slate-500">Total Enrolled</p>
                        <p className="text-2xl font-bold">{enrollmentData.deltas?.reduce((s: number, d: any) => s + d.currentEnrolled, 0).toLocaleString()}</p>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-3 text-center">
                        <p className="text-xs text-slate-500">Programs with Growth</p>
                        <p className="text-2xl font-bold">{enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).length}</p>
                      </div>
                    </div>
                    {enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).length > 0 && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b bg-blue-50/50">
                              <th className="text-left py-2 px-3 font-medium">Program</th>
                              <th className="text-right py-2 px-3 font-medium">New</th>
                              <th className="text-right py-2 px-3 font-medium">Previous</th>
                              <th className="text-right py-2 px-3 font-medium">Current</th>
                              <th className="text-right py-2 px-3 font-medium">Growth</th>
                            </tr>
                          </thead>
                          <tbody>
                            {enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).map((d: any, i: number) => (
                              <tr key={i} className="border-b hover:bg-blue-50/30">
                                <td className="py-1.5 px-3">
                                  <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${programColors[d.programType] || "bg-slate-50 text-slate-700"}`}>
                                    {d.programType}
                                  </span>
                                </td>
                                <td className="py-1.5 px-3 text-right font-bold text-blue-700">+{d.newEnrollments}</td>
                                <td className="py-1.5 px-3 text-right tabular-nums text-slate-500">{d.previousEnrolled.toLocaleString()}</td>
                                <td className="py-1.5 px-3 text-right tabular-nums">{d.currentEnrolled.toLocaleString()}</td>
                                <td className="py-1.5 px-3 text-right text-xs text-green-600">
                                  {d.previousEnrolled > 0 ? `+${((d.newEnrollments / d.previousEnrolled) * 100).toFixed(1)}%` : "New"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="bg-blue-50 font-bold">
                              <td className="py-2 px-3">Total</td>
                              <td className="py-2 px-3 text-right text-blue-700">+{enrollmentData.totalNewEnrollments}</td>
                              <td className="py-2 px-3" colSpan={3}></td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {(!enrollmentData || (enrollmentData.totalNewEnrollments === 0 && (!enrollmentData.deltas || enrollmentData.deltas.length === 0))) && (
                <Card>
                  <CardContent className="py-12 text-center">
                    <Heart className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <p className="text-sm text-slate-500 font-medium">No patient enrollment data for {MONTH_DISPLAY[staffMonth]} {staffYear}</p>
                    <p className="text-xs text-slate-400 mt-1">Run a ThoroughCare sync to pull the latest patient data.</p>
                  </CardContent>
                </Card>
              )}

              {athenaPracticeId && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4" /> AthenaOne Patient Sync
                    </CardTitle>
                    <p className="text-xs text-slate-500">Sync patient demographics from AthenaOne EHR.</p>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={syncAthenaPatients}
                        disabled={syncingAthena}
                        className="bg-blue-600 hover:bg-blue-700"
                      >
                        {syncingAthena ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Download className="w-3 h-3 mr-1" />}
                        Sync Patients from AthenaOne
                      </Button>
                    </div>
                    {athenaSyncResult && (
                      <div className={`mt-3 p-3 rounded-lg border text-sm ${athenaSyncResult.success ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}>
                        <p className="font-medium">{athenaSyncResult.message}</p>
                        {athenaSyncResult.success && (
                          <p className="text-xs mt-1">
                            Fetched: {athenaSyncResult.totalFetched} | New: {athenaSyncResult.created} | Updated: {athenaSyncResult.updated}
                            {athenaSyncResult.errors > 0 && ` | Errors: ${athenaSyncResult.errors}`}
                          </p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              <PracticePatientList practiceId={practice.id} onOpenChart={(id) => setPatientChartId(id)} />
            </>
          )}
        </TabsContent>

        <TabsContent value="billing" className="mt-4 space-y-4">
          <BillingExportCard />
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Settings className="w-4 h-4" /> Billing Configuration
              </CardTitle>
              <p className="text-xs text-slate-500">Choose how invoice rates are determined for this practice.</p>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="billingMode"
                        value="allowable_claim_rate"
                        checked={billingMode === "allowable_claim_rate"}
                        onChange={() => setBillingMode("allowable_claim_rate")}
                        className="accent-blue-600"
                      />
                      <span className="text-sm font-medium">Allowable Claim Rate</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="billingMode"
                        value="reimbursed_amount"
                        checked={billingMode === "reimbursed_amount"}
                        onChange={() => setBillingMode("reimbursed_amount")}
                        className="accent-blue-600"
                      />
                      <span className="text-sm font-medium">Reimbursed Amount (ERA/EOB)</span>
                    </label>
                  </div>

                  {billingMode === "allowable_claim_rate" && (
                    <div className="flex items-end gap-3 p-3 bg-blue-50 rounded-lg border border-blue-100">
                      <div>
                        <label className="text-xs text-blue-700 font-medium mb-1 block">Invoice Rate Tier</label>
                        <select
                          className="border border-blue-200 rounded px-3 py-1.5 text-sm bg-white"
                          value={claimRateTier}
                          onChange={(e) => setClaimRateTier(parseInt(e.target.value))}
                        >
                          <option value={60}>60% of Claim Rate</option>
                          <option value={55}>55% of Claim Rate</option>
                          <option value={50}>50% of Claim Rate</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-blue-600">
                        <Info className="w-3.5 h-3.5" />
                        Invoice rates auto-calculate from claim rate x {claimRateTier}%
                      </div>
                    </div>
                  )}

                  {billingMode === "reimbursed_amount" && (
                    <div className="p-3 bg-amber-50 rounded-lg border border-amber-200">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-sm font-medium text-amber-800">ERA/EOB Upload Required</p>
                          <p className="text-xs text-amber-600 mt-1">
                            Invoice rate = 50% of the reimbursed amount from ERA/EOB data. Upload 835 files in the ERA/EOB tab to set rates for this practice.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  <Button
                    size="sm"
                    onClick={saveBillingSettings}
                    disabled={savingBillingSettings}
                    className="w-fit bg-blue-600 hover:bg-blue-700"
                  >
                    {savingBillingSettings ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                    Save Billing Settings
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Billing Rates</CardTitle>
              <p className="text-xs text-slate-500">
                {billingMode === "allowable_claim_rate"
                  ? `Invoice rates are auto-calculated at ${claimRateTier}% of the claim rate. Rates are read-only in this mode.`
                  : "Invoice rates are derived from ERA/EOB reimbursed amounts at 50%. Upload ERA files to populate rates."}
              </p>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-3 mb-4">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Program</label>
                  <select className="border rounded px-3 py-1.5 text-sm" value={rateProgram} onChange={(e) => setRateProgram(e.target.value)}>
                    {PROGRAMS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Year</label>
                  <select className="border rounded px-3 py-1.5 text-sm" value={rateYear} onChange={(e) => setRateYear(parseInt(e.target.value))}>
                    {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>

              {billingMode === "reimbursed_amount" ? (
                eraRatesLoading ? (
                  <div className="flex items-center justify-center py-6">
                    <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                  </div>
                ) : Object.keys(eraRates).length === 0 ? (
                  <div className="text-center py-6">
                    <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-2" />
                    <p className="text-sm text-slate-600 font-medium">No ERA/EOB data available</p>
                    <p className="text-xs text-slate-400 mt-1">Upload 835 files in the ERA/EOB tab to populate reimbursed rates for this practice.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-slate-50">
                          <th className="text-left py-2 px-3 font-medium">CPT Code</th>
                          <th className="text-right py-2 px-3 font-medium">Avg Reimbursed</th>
                          <th className="text-right py-2 px-3 font-medium">Invoice Rate (50%)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(eraRates).sort(([a], [b]) => a.localeCompare(b)).map(([code, avgPaidCents]) => (
                          <tr key={code} className="border-b hover:bg-slate-50">
                            <td className="py-2 px-3 font-mono text-xs">{code}</td>
                            <td className="py-2 px-3 text-right text-slate-500">{formatCurrency(avgPaidCents)}</td>
                            <td className="py-2 px-3 text-right font-medium text-blue-700">{formatCurrency(Math.round(avgPaidCents * 0.5))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : ratesLoading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              ) : filteredRates.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-4">No billing codes found for {rateProgram} in {rateYear}.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b bg-slate-50">
                        <th className="text-left py-2 px-3 font-medium">CPT Code</th>
                        <th className="text-left py-2 px-3 font-medium">Description</th>
                        <th className="text-right py-2 px-3 font-medium">Claim Rate</th>
                        <th className="text-right py-2 px-3 font-medium">Invoice Rate ({claimRateTier}%)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRates.map((r: any) => (
                        <tr key={r.id} className="border-b hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono text-xs">{r.cptCode}</td>
                          <td className="py-2 px-3 text-slate-600 text-xs">{r.description || "—"}</td>
                          <td className="py-2 px-3 text-right text-slate-500">{formatCurrency(r.claimRateCents)}</td>
                          <td className="py-2 px-3 text-right font-medium text-blue-700">{formatCurrency(r.invoiceRateCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integrations" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4" /> AthenaOne EHR Integration
              </CardTitle>
              <p className="text-xs text-slate-500">Connect this practice to AthenaOne to sync patient data for care managers.</p>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="text-xs text-slate-500 font-medium mb-1 block">AthenaOne Practice ID</label>
                    <input
                      type="text"
                      className="border rounded px-3 py-1.5 text-sm w-full"
                      placeholder="e.g. 195900"
                      value={athenaPracticeId}
                      onChange={(e) => setAthenaPracticeId(e.target.value)}
                    />
                  </div>
                  <Button
                    size="sm"
                    onClick={saveAthenaConfig}
                    disabled={savingAthenaConfig}
                    className="bg-slate-700 hover:bg-slate-600"
                  >
                    {savingAthenaConfig ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                    Save
                  </Button>
                </div>

                {athenaPracticeId && (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={testAthenaConnection}
                      disabled={testingAthena}
                    >
                      {testingAthena ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                      Test Connection
                    </Button>
                    <Button
                      size="sm"
                      onClick={syncAthenaPatients}
                      disabled={syncingAthena}
                      className="bg-blue-600 hover:bg-blue-700"
                    >
                      {syncingAthena ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Download className="w-3 h-3 mr-1" />}
                      Sync Patients
                    </Button>
                  </div>
                )}

                {athenaTestResult && (
                  <div className={`p-3 rounded-lg border text-sm ${athenaTestResult.success ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}>
                    {athenaTestResult.message}
                  </div>
                )}

                {athenaSyncResult && (
                  <div className={`p-3 rounded-lg border text-sm ${athenaSyncResult.success ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}>
                    <p className="font-medium">{athenaSyncResult.message}</p>
                    {athenaSyncResult.success && (
                      <p className="text-xs mt-1">
                        Fetched: {athenaSyncResult.totalFetched} | New: {athenaSyncResult.created} | Updated: {athenaSyncResult.updated}
                        {athenaSyncResult.errors > 0 && ` | Errors: ${athenaSyncResult.errors}`}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="w-4 h-4" /> ThoroughCare Connection
              </CardTitle>
              <p className="text-xs text-slate-500">This practice is linked to ThoroughCare for care management data.</p>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Org ID:</span>
                  <span className="font-mono text-sm font-medium">{practice.thoroughcareId || "Not configured"}</span>
                </div>
                {practice.thoroughcareAlias && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Alias:</span>
                    <span className="font-mono text-sm font-medium">{practice.thoroughcareAlias}</span>
                  </div>
                )}
                {practice.tcDepartment && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Department:</span>
                    <span className="text-sm">{practice.tcDepartment}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <PhoneSetupAdmin practiceId={practice.id} />
        </TabsContent>

        <TabsContent value="clinic-profile" className="mt-4">
          <ClinicProfileDetail practiceId={practice.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function EraTab({ practices, currentMonth, currentYear, lynkPracticeId, departmentsByPractice }: { practices: any[]; currentMonth: string; currentYear: number; lynkPracticeId: number | null; departmentsByPractice: Record<number, string[]> }) {
  const MONTHS_LIST = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const MONTH_DISPLAY: Record<string, string> = {
    JAN: "January", FEB: "February", MAR: "March", APR: "April",
    MAY: "May", JUN: "June", JUL: "July", AUG: "August",
    SEP: "September", OCT: "October", NOV: "November", DEC: "December",
  };

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedPractice, setSelectedPractice] = useState<string>("all");
  const [uploading, setUploading] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPractice, setUploadPractice] = useState<string>("");
  const [viewingUpload, setViewingUpload] = useState<number | null>(null);
  const [reconView, setReconView] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragCounterRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
    };
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);

  const otherPractices = practices.filter(p => p.id !== lynkPracticeId);

  const { data: uploadsData, refetch: refetchUploads } = useQuery({
    queryKey: ["/api/admin/era/uploads", selectedPractice, selectedMonth, selectedYear],
    queryFn: async () => {
      const params = new URLSearchParams({ month: selectedMonth, year: String(selectedYear) });
      if (selectedPractice !== "all") params.set("practiceId", selectedPractice);
      const res = await adminFetch(`/api/admin/era/uploads?${params}`);
      return res.json();
    },
  });

  const { data: detailData } = useQuery({
    queryKey: ["/api/admin/era/uploads", viewingUpload],
    queryFn: async () => {
      if (!viewingUpload) return null;
      const res = await adminFetch(`/api/admin/era/uploads/${viewingUpload}`);
      return res.json();
    },
    enabled: viewingUpload !== null,
  });

  const { data: reconData } = useQuery({
    queryKey: ["/api/admin/era/reconciliation", selectedPractice, selectedMonth, selectedYear],
    queryFn: async () => {
      const params = new URLSearchParams({ month: selectedMonth, year: String(selectedYear) });
      if (selectedPractice !== "all") params.set("practiceId", selectedPractice);
      const res = await adminFetch(`/api/admin/era/reconciliation?${params}`);
      return res.json();
    },
    enabled: reconView,
  });

  const handleUpload = async () => {
    if (!uploadFile || !uploadPractice) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", uploadFile);
      formData.append("practiceId", uploadPractice);
      formData.append("month", selectedMonth);
      formData.append("year", String(selectedYear));

      const token = getAdminToken();
      const res = await fetch("/api/admin/era/upload", {
        method: "POST",
        credentials: "same-origin",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: formData,
      });
      const data = await res.json();
      if (data.success) {
        setUploadFile(null);
        setUploadPractice("");
        refetchUploads();
      } else {
        alert(data.message || "Upload failed");
      }
    } catch (err: any) {
      alert(err.message || "Upload error");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this ERA upload and all its line items?")) return;
    try {
      await adminFetch(`/api/admin/era/uploads/${id}`, { method: "DELETE" });
      refetchUploads();
      if (viewingUpload === id) setViewingUpload(null);
    } catch {}
  };

  const uploads = uploadsData?.uploads || [];
  const detail = detailData?.lineItems || [];
  const detailUpload = detailData?.upload;
  const recon = reconData;

  if (viewingUpload && detailUpload) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => setViewingUpload(null)} className="gap-1.5">
          <ChevronLeft className="w-4 h-4" /> Back to Uploads
        </Button>
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5" />
              {detailUpload.filename}
            </CardTitle>
            <div className="flex flex-wrap gap-4 text-xs text-slate-500 mt-1">
              <span>Practice ID: {detailUpload.practiceId}</span>
              <span>{MONTH_DISPLAY[detailUpload.month] || detailUpload.month} {detailUpload.year}</span>
              <span>Claims: {detailUpload.totalClaims}</span>
              <span className={`font-medium ${detailUpload.status === "processed" ? "text-green-600" : "text-amber-600"}`}>
                {detailUpload.status}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div className="bg-blue-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-blue-700">${((detailUpload.totalBilledCents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                <div className="text-xs text-blue-600">Total Billed</div>
              </div>
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-green-700">${((detailUpload.totalPaidCents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                <div className="text-xs text-green-600">Total Paid</div>
              </div>
              <div className="bg-amber-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-amber-700">${((detailUpload.totalAdjustmentCents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</div>
                <div className="text-xs text-amber-600">Adjustments</div>
              </div>
              <div className="bg-slate-50 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-slate-700">{detailUpload.matchedClaims}/{detail.length}</div>
                <div className="text-xs text-slate-600">Matched/Total Lines</div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-slate-50">
                    <th className="text-left py-2 px-2 font-medium">Patient</th>
                    <th className="text-left py-2 px-2 font-medium">CPT</th>
                    <th className="text-left py-2 px-2 font-medium">Program</th>
                    <th className="text-right py-2 px-2 font-medium">Billed</th>
                    <th className="text-right py-2 px-2 font-medium">Paid</th>
                    <th className="text-right py-2 px-2 font-medium">Expected</th>
                    <th className="text-right py-2 px-2 font-medium">Variance</th>
                    <th className="text-left py-2 px-2 font-medium">Status</th>
                    <th className="text-left py-2 px-2 font-medium">Adj Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.map((li: any) => {
                    const variance = li.varianceCents || 0;
                    const hasVariance = variance !== 0;
                    return (
                      <tr key={li.id} className={`border-b hover:bg-slate-50 ${hasVariance ? "bg-amber-50/50" : ""}`}>
                        <td className="py-1.5 px-2">{li.patientName || "—"}</td>
                        <td className="py-1.5 px-2 font-mono">{li.cptCode}</td>
                        <td className="py-1.5 px-2">
                          <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                            li.programType === "UNKNOWN" ? "bg-slate-100 text-slate-500" : "bg-blue-100 text-blue-700"
                          }`}>{li.programType}</span>
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono">${((li.billedCents || 0) / 100).toFixed(2)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">${((li.paidCents || 0) / 100).toFixed(2)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">{li.systemRevenueCents !== null ? `$${(li.systemRevenueCents / 100).toFixed(2)}` : "—"}</td>
                        <td className={`py-1.5 px-2 text-right font-mono font-medium ${variance > 0 ? "text-green-600" : variance < 0 ? "text-red-600" : "text-slate-400"}`}>
                          {li.varianceCents !== null ? `${variance > 0 ? "+" : ""}$${(variance / 100).toFixed(2)}` : "—"}
                        </td>
                        <td className="py-1.5 px-2">
                          <span className={`px-1.5 py-0.5 rounded text-xs ${
                            li.matchStatus === "matched" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"
                          }`}>{li.matchStatus}</span>
                        </td>
                        <td className="py-1.5 px-2 text-slate-500 max-w-[150px] truncate" title={li.adjustmentReason}>{li.adjustmentReason || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {detail.length === 0 && <p className="text-sm text-slate-500 text-center py-6">No line items found.</p>}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select className="border rounded px-3 py-1.5 text-sm" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}>
          {MONTHS_LIST.map(m => <option key={m} value={m}>{MONTH_DISPLAY[m]}</option>)}
        </select>
        <select className="border rounded px-3 py-1.5 text-sm" value={selectedYear} onChange={(e) => setSelectedYear(parseInt(e.target.value))}>
          {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className="border rounded px-3 py-1.5 text-sm" value={selectedPractice} onChange={(e) => setSelectedPractice(e.target.value)}>
          <option value="all">All Practices</option>
          {(() => {
            const lynkDepts = (lynkPracticeId && departmentsByPractice[lynkPracticeId]) ? departmentsByPractice[lynkPracticeId] : [];
            const regEntries = otherPractices.map((p: any) => ({ key: String(p.id), value: String(p.id), name: p.name }));
            const deptEntries = lynkDepts.map(d => ({ key: `dept:${d}`, value: `dept:${d}`, name: d }));
            return [...regEntries, ...deptEntries].sort((a, b) => a.name.localeCompare(b.name)).map(e => (
              <option key={e.key} value={e.value}>{e.name}</option>
            ));
          })()}
        </select>
        <Button
          variant={reconView ? "default" : "outline"}
          size="sm"
          className="gap-1.5 ml-auto"
          onClick={() => setReconView(!reconView)}
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          {reconView ? "Hide Reconciliation" : "View Reconciliation"}
        </Button>
      </div>

      {reconView && recon && (
        <Card className="border-blue-200 bg-blue-50/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <ArrowUpDown className="w-5 h-5 text-blue-600" />
              Reconciliation Summary — {MONTH_DISPLAY[selectedMonth]} {selectedYear}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
              <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                <div className="text-lg font-bold text-green-700">${recon.summary?.totalPaid?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || "0.00"}</div>
                <div className="text-xs text-slate-500">Total Paid (ERA)</div>
              </div>
              <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                <div className="text-lg font-bold text-blue-700">${recon.summary?.totalSystemRevenue?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || "0.00"}</div>
                <div className="text-xs text-slate-500">Expected (Fee Schedule)</div>
              </div>
              <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                <div className={`text-lg font-bold ${(recon.summary?.totalVariance || 0) > 0 ? "text-green-600" : (recon.summary?.totalVariance || 0) < 0 ? "text-red-600" : "text-slate-700"}`}>
                  {(recon.summary?.totalVariance || 0) > 0 ? "+" : ""}${recon.summary?.totalVariance?.toLocaleString(undefined, { minimumFractionDigits: 2 }) || "0.00"}
                </div>
                <div className="text-xs text-slate-500">Variance</div>
              </div>
              <div className="bg-white rounded-lg p-3 text-center shadow-sm">
                <div className="text-lg font-bold text-amber-700">{recon.summary?.discrepancyCount || 0}</div>
                <div className="text-xs text-slate-500">Lines with Discrepancy</div>
              </div>
            </div>

            {recon.discrepancies?.length > 0 && (
              <div className="overflow-x-auto">
                <h4 className="text-sm font-medium text-slate-700 mb-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" /> Discrepancies
                </h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b bg-white">
                      <th className="text-left py-2 px-2 font-medium">Patient</th>
                      <th className="text-left py-2 px-2 font-medium">CPT</th>
                      <th className="text-left py-2 px-2 font-medium">Program</th>
                      <th className="text-right py-2 px-2 font-medium">Paid</th>
                      <th className="text-right py-2 px-2 font-medium">Expected</th>
                      <th className="text-right py-2 px-2 font-medium">Variance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recon.discrepancies.slice(0, 50).map((d: any, i: number) => (
                      <tr key={i} className="border-b">
                        <td className="py-1.5 px-2">{d.patientName || "—"}</td>
                        <td className="py-1.5 px-2 font-mono">{d.cptCode}</td>
                        <td className="py-1.5 px-2">{d.programType}</td>
                        <td className="py-1.5 px-2 text-right font-mono">${d.paidDollars?.toFixed(2)}</td>
                        <td className="py-1.5 px-2 text-right font-mono">${d.systemRevenueDollars?.toFixed(2)}</td>
                        <td className={`py-1.5 px-2 text-right font-mono font-medium ${d.varianceDollars > 0 ? "text-green-600" : "text-red-600"}`}>
                          {d.varianceDollars > 0 ? "+" : ""}${d.varianceDollars?.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {recon.discrepancies.length > 50 && <p className="text-xs text-slate-500 mt-2">Showing first 50 of {recon.discrepancies.length} discrepancies.</p>}
              </div>
            )}
            {recon.discrepancies?.length === 0 && recon.summary?.lineCount > 0 && (
              <p className="text-sm text-green-600 text-center py-4 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> All matched line items reconcile with expected rates.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Upload className="w-5 h-5" />
            Upload ERA/EOB File
          </CardTitle>
          <p className="text-xs text-slate-500">Upload an X12 835 Electronic Remittance Advice or PDF EOB file for parsing and reconciliation.</p>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-3 mb-4">
            <div className="flex-1 min-w-[200px]">
              <label className="text-xs font-medium text-slate-600 block mb-1">Practice</label>
              <select className="border rounded px-3 py-1.5 text-sm w-full" value={uploadPractice} onChange={(e) => setUploadPractice(e.target.value)}>
                <option value="">Select practice...</option>
                {(() => {
                  const lynkDepts2 = (lynkPracticeId && departmentsByPractice[lynkPracticeId]) ? departmentsByPractice[lynkPracticeId] : [];
                  const regEntries = otherPractices.map((p: any) => ({ key: String(p.id), value: String(p.id), name: p.name }));
                  const deptEntries = lynkDepts2.map(d => ({ key: `dept:${d}`, value: `dept:${d}`, name: d }));
                  return [...regEntries, ...deptEntries].sort((a, b) => a.name.localeCompare(b.name)).map(e => (
                    <option key={e.key} value={e.value}>{e.name}</option>
                  ));
                })()}
              </select>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".835,.edi,.txt,.x12,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setUploadFile(file);
              e.target.value = "";
            }}
          />

          <div
            className={`relative border-2 border-dashed rounded-lg p-8 text-center transition-all ${
              dragging
                ? "border-blue-500 bg-blue-50 shadow-lg shadow-blue-100"
                : uploadFile
                ? "border-green-400 bg-green-50/50"
                : "border-slate-300 bg-slate-50/50 hover:border-slate-400"
            }`}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragCounterRef.current++;
              if (dragCounterRef.current === 1) setDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "copy";
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragCounterRef.current--;
              if (dragCounterRef.current === 0) setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              dragCounterRef.current = 0;
              setDragging(false);
              const files = e.dataTransfer.files;
              const items = e.dataTransfer.items;
              if (files && files.length > 0) {
                setUploadFile(files[0]);
                return;
              }
              if (items && items.length > 0) {
                for (let i = 0; i < items.length; i++) {
                  if (items[i].kind === "file") {
                    const file = items[i].getAsFile();
                    if (file) {
                      setUploadFile(file);
                      return;
                    }
                  }
                }
                for (let i = 0; i < items.length; i++) {
                  if (items[i].kind === "string") {
                    items[i].getAsString(async (urlOrData: string) => {
                      try {
                        const response = await fetch(urlOrData);
                        if (response.ok) {
                          const blob = await response.blob();
                          const urlParts = urlOrData.split("/");
                          const filename = urlParts[urlParts.length - 1] || "dropped-file";
                          const droppedFile = new File([blob], decodeURIComponent(filename), { type: blob.type || "application/octet-stream" });
                          setUploadFile(droppedFile);
                        }
                      } catch {
                        fileInputRef.current?.click();
                      }
                    });
                    return;
                  }
                }
              }
            }}
          >
            {dragging ? (
              <>
                <Download className="w-12 h-12 text-blue-500 mx-auto mb-3 animate-bounce" />
                <p className="text-base font-semibold text-blue-600">Drop your file here!</p>
              </>
            ) : uploadFile ? (
              <div className="flex items-center gap-4 text-left">
                <FileSpreadsheet className="w-10 h-10 text-green-500 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-green-700 truncate">{uploadFile.name}</p>
                  <p className="text-xs text-green-600 mt-0.5">{(uploadFile.size / 1024).toFixed(1)} KB</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Button variant="outline" size="sm" className="gap-1.5 text-slate-600" onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                    Change File
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5 text-red-500 hover:text-red-700 hover:border-red-300" onClick={(e) => { e.stopPropagation(); setUploadFile(null); }}>
                    <X className="w-3.5 h-3.5" /> Remove
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Upload className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                <Button variant="outline" size="sm" className="gap-1.5 mb-3" onClick={() => fileInputRef.current?.click()}>
                  <Upload className="w-3.5 h-3.5" /> Choose File
                </Button>
                <p className="text-xs text-slate-400">or drag & drop your file here</p>
                <p className="text-[10px] text-slate-400 mt-1">Accepted: .835, .edi, .txt, .x12, .pdf</p>
              </>
            )}
          </div>

          <div className="mt-4 flex justify-end">
            <Button
              size="sm"
              disabled={!uploadFile || !uploadPractice || uploading}
              onClick={handleUpload}
              className="gap-1.5"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              {uploading ? "Processing..." : "Upload & Parse"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Upload History — {MONTH_DISPLAY[selectedMonth]} {selectedYear}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50">
                  <th className="text-left py-2 px-3 font-medium">Filename</th>
                  <th className="text-left py-2 px-3 font-medium">Practice</th>
                  <th className="text-right py-2 px-3 font-medium">Claims</th>
                  <th className="text-right py-2 px-3 font-medium">Paid</th>
                  <th className="text-right py-2 px-3 font-medium">Billed</th>
                  <th className="text-center py-2 px-3 font-medium">Matched</th>
                  <th className="text-left py-2 px-3 font-medium">Status</th>
                  <th className="text-left py-2 px-3 font-medium">Uploaded</th>
                  <th className="text-right py-2 px-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {uploads.map((u: any) => {
                  const practice = practices.find(p => p.id === u.practiceId);
                  return (
                    <tr key={u.id} className="border-b hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium text-blue-700 hover:underline cursor-pointer" onClick={() => setViewingUpload(u.id)}>
                        {u.filename}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{practice?.name || `ID ${u.practiceId}`}</td>
                      <td className="py-2 px-3 text-right">{u.totalClaims}</td>
                      <td className="py-2 px-3 text-right font-mono">${((u.totalPaidCents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                      <td className="py-2 px-3 text-right font-mono">${((u.totalBilledCents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                      <td className="py-2 px-3 text-center">
                        <span className="text-green-600">{u.matchedClaims}</span>
                        <span className="text-slate-400">/</span>
                        <span className="text-slate-600">{(u.matchedClaims || 0) + (u.unmatchedClaims || 0)}</span>
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          u.status === "processed" ? "bg-green-100 text-green-700" :
                          u.status === "parse_errors" ? "bg-red-100 text-red-700" :
                          "bg-amber-100 text-amber-700"
                        }`}>{u.status}</span>
                      </td>
                      <td className="py-2 px-3 text-xs text-slate-500">
                        {u.uploadedAt ? new Date(u.uploadedAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setViewingUpload(u.id)} className="h-7 w-7 p-0">
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => handleDelete(u.id)} className="h-7 w-7 p-0 text-red-500 hover:text-red-700">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {uploads.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-6">
                No ERA/EOB files uploaded for {MONTH_DISPLAY[selectedMonth]} {selectedYear}. Upload a file above to begin reconciliation.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const FLAG_COLOR_MAP: Record<string, { bg: string; text: string; border: string }> = {
  blue: { bg: "bg-blue-500", text: "text-white", border: "border-blue-600" },
  green: { bg: "bg-green-500", text: "text-white", border: "border-green-600" },
  red: { bg: "bg-red-500", text: "text-white", border: "border-red-600" },
  orange: { bg: "bg-orange-500", text: "text-white", border: "border-orange-600" },
  purple: { bg: "bg-purple-500", text: "text-white", border: "border-purple-600" },
  yellow: { bg: "bg-yellow-400", text: "text-gray-900", border: "border-yellow-500" },
  pink: { bg: "bg-pink-500", text: "text-white", border: "border-pink-600" },
  teal: { bg: "bg-teal-500", text: "text-white", border: "border-teal-600" },
  gray: { bg: "bg-gray-400", text: "text-white", border: "border-gray-500" },
  indigo: { bg: "bg-indigo-500", text: "text-white", border: "border-indigo-600" },
};

// ── Add Practice Dialog with NPI Registry auto-lookup ──────────────────────
const US_STATES = ["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC"];

function AddPracticeDialog({ open, onClose, onSuccess }: { open: boolean; onClose: () => void; onSuccess: (practice: any) => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [step, setStep] = useState<"search" | "review">("search");
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<any[]>([]);
  const [searched, setSearched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "", npi: "", address: "", city: "", state: "", zipCode: "", phone: "", specialty: "", status: "active",
  });

  const reset = () => {
    setStep("search"); setQuery(""); setStateFilter(""); setResults([]); setSearched(false);
    setForm({ name: "", npi: "", address: "", city: "", state: "", zipCode: "", phone: "", specialty: "", status: "active" });
  };

  const handleClose = () => { reset(); onClose(); };

  const handleSearch = async () => {
    if (!query.trim()) return;
    setSearching(true); setSearched(false);
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (stateFilter && stateFilter !== "all") params.set("state", stateFilter);
      const r = await adminFetch(`/api/admin/npi-lookup?${params.toString()}`);
      const data = await r.json();
      setResults(data.results || []);
    } catch {
      toast({ title: "NPI search failed", variant: "destructive" });
    }
    setSearching(false); setSearched(true);
  };

  const selectResult = (r: any) => {
    setForm({ name: r.name, npi: r.npi, address: r.address, city: r.city, state: r.state, zipCode: r.zipCode, phone: r.phone, specialty: r.specialty, status: "active" });
    setStep("review");
  };

  const startManual = () => {
    setForm({ name: query.trim(), npi: "", address: "", city: "", state: stateFilter === "all" ? "" : stateFilter, zipCode: "", phone: "", specialty: "", status: "active" });
    setStep("review");
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const r = await apiRequest("POST", "/api/admin/practices", form);
      const data = await r.json();
      if (!data.success) throw new Error(data.message || "Failed to create practice");
      toast({ title: "Practice added", description: `${form.name} has been added.` });
      qc.invalidateQueries({ queryKey: ["/api/admin/practices"] });
      onSuccess(data.practice);
      handleClose();
    } catch (e: any) {
      toast({ title: "Failed to add practice", description: e.message, variant: "destructive" });
    }
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Hospital className="w-4 h-4 text-blue-600" />
            {step === "search" ? "Add New Practice" : "Review & Confirm"}
          </DialogTitle>
        </DialogHeader>

        {step === "search" ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">
              Search by practice name or 10-digit NPI number. Results are pulled from the <strong>CMS NPI Registry</strong> to pre-fill clinic information.
            </p>
            <div className="flex gap-2">
              <Input
                placeholder="e.g. Cardiology Associates or 1234567890"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                className="flex-1"
              />
              <Select value={stateFilter} onValueChange={setStateFilter}>
                <SelectTrigger className="w-24">
                  <SelectValue placeholder="State" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  {US_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button onClick={handleSearch} disabled={!query.trim() || searching}>
                {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              </Button>
            </div>

            {searching && (
              <div className="py-6 text-center text-sm text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" /> Searching NPI Registry…
              </div>
            )}

            {!searching && searched && results.length === 0 && (
              <div className="py-4 text-center space-y-3">
                <p className="text-sm text-slate-500">No matches found in the NPI Registry.</p>
                <Button variant="outline" size="sm" onClick={startManual}>
                  <Plus className="w-3.5 h-3.5 mr-1.5" /> Add manually
                </Button>
              </div>
            )}

            {results.length > 0 && (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {results.map((r: any) => (
                  <button
                    key={r.npi}
                    onClick={() => selectResult(r)}
                    className="w-full text-left p-3 border rounded-lg hover:bg-blue-50 hover:border-blue-300 transition-colors group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-sm text-slate-800 group-hover:text-blue-700">{r.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {[r.address, r.city, r.state, r.zipCode].filter(Boolean).join(", ")}
                        </p>
                        {r.specialty && <p className="text-xs text-slate-400 mt-0.5">{r.specialty}</p>}
                      </div>
                      <div className="text-right flex-shrink-0">
                        <span className="text-xs font-mono text-slate-400">NPI {r.npi}</span>
                        {r.phone && <p className="text-xs text-slate-400">{r.phone}</p>}
                      </div>
                    </div>
                  </button>
                ))}
                <div className="pt-1 border-t">
                  <Button variant="ghost" size="sm" className="w-full text-xs text-slate-500" onClick={startManual}>
                    Not listed? Add manually
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className={`flex items-center gap-2 p-2.5 rounded-lg text-xs ${form.npi ? "bg-green-50 text-green-700 border border-green-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
              {form.npi
                ? <><Check className="w-3.5 h-3.5 flex-shrink-0" /> Pre-filled from NPI Registry — NPI {form.npi}. Review and edit before saving.</>
                : <><Info className="w-3.5 h-3.5 flex-shrink-0" /> Entering manually. Fill in the details below.</>
              }
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Practice Name <span className="text-red-500">*</span></label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Practice name" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">NPI Number</label>
                  <Input value={form.npi} onChange={e => setForm(f => ({ ...f, npi: e.target.value }))} placeholder="10-digit NPI" />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">Phone</label>
                  <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="(555) 555-5555" />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Street Address</label>
                <Input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} placeholder="123 Main St" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="text-xs font-medium text-slate-600 mb-1 block">City</label>
                  <Input value={form.city} onChange={e => setForm(f => ({ ...f, city: e.target.value }))} placeholder="City" />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">State</label>
                  <Select value={form.state} onValueChange={v => setForm(f => ({ ...f, state: v }))}>
                    <SelectTrigger><SelectValue placeholder="State" /></SelectTrigger>
                    <SelectContent>
                      {US_STATES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600 mb-1 block">ZIP</label>
                  <Input value={form.zipCode} onChange={e => setForm(f => ({ ...f, zipCode: e.target.value }))} placeholder="00000" />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-600 mb-1 block">Specialty</label>
                <Input value={form.specialty} onChange={e => setForm(f => ({ ...f, specialty: e.target.value }))} placeholder="e.g. Internal Medicine" />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setStep("search")}>← Back to Search</Button>
              <Button onClick={handleSave} disabled={!form.name.trim() || saving}>
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
                Add Practice
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PatientFlagsManager({ practices }: { practices: any[] }) {
  const { data: flags = [], isLoading } = useQuery<any[]>({ queryKey: ["/api/admin/flags"] });
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingFlag, setEditingFlag] = useState<any | null>(null);
  const [newFlagName, setNewFlagName] = useState("");
  const [newFlagColor, setNewFlagColor] = useState("blue");
  const [newFlagScope, setNewFlagScope] = useState<"all" | "practice">("all");
  const [newFlagPracticeId, setNewFlagPracticeId] = useState<number | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const createFlag = useMutation({
    mutationFn: async (data: { name: string; color: string; isGlobal: boolean; practiceId: number | null }) => {
      const res = await apiRequest("POST", "/api/admin/flags", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/flags"] });
      setShowAddDialog(false);
      setNewFlagName("");
      setNewFlagColor("blue");
      setNewFlagScope("all");
      setNewFlagPracticeId(null);
      toast({ title: "Flag created" });
    },
    onError: () => toast({ title: "Failed to create flag", variant: "destructive" }),
  });

  const updateFlag = useMutation({
    mutationFn: async ({ id, ...data }: { id: number; name?: string; color?: string }) => {
      const res = await apiRequest("PUT", `/api/admin/flags/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/flags"] });
      setEditingFlag(null);
      toast({ title: "Flag updated" });
    },
    onError: () => toast({ title: "Failed to update flag", variant: "destructive" }),
  });

  const deleteFlag = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/admin/flags/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/flags"] });
      toast({ title: "Flag removed" });
    },
    onError: () => toast({ title: "Failed to remove flag", variant: "destructive" }),
  });

  const colorOptions = Object.entries(FLAG_COLOR_MAP);

  if (isLoading) return <div className="flex items-center justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3 border-b">
          <CardTitle className="text-base flex items-center gap-2"><Flag className="w-4 h-4" /> Patient Flags</CardTitle>
          <Button size="sm" onClick={() => setShowAddDialog(true)} className="gap-1"><Plus className="w-3.5 h-3.5" /> Add new Flag</Button>
        </CardHeader>
        <CardContent className="p-0">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-slate-50/80">
                <th className="text-left text-xs font-medium text-slate-500 px-4 py-2.5 w-[40%]">Flag</th>
                <th className="text-left text-xs font-medium text-slate-500 px-4 py-2.5 w-[20%]">Actions</th>
                <th className="text-left text-xs font-medium text-slate-500 px-4 py-2.5 w-[40%]">Group Actions</th>
              </tr>
            </thead>
            <tbody>
              {flags.map((flag: any) => {
                const colors = FLAG_COLOR_MAP[flag.color] || FLAG_COLOR_MAP.blue;
                const isEditing = editingFlag?.id === flag.id;
                return (
                  <tr key={flag.id} className="border-b last:border-b-0 hover:bg-slate-50/50">
                    <td className="px-4 py-2.5">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <Input
                            value={editingFlag.name}
                            onChange={(e) => setEditingFlag({ ...editingFlag, name: e.target.value })}
                            className="h-8 text-sm w-48"
                          />
                          <div className="flex gap-1">
                            {colorOptions.map(([colorKey, colorVal]) => (
                              <button key={colorKey} onClick={() => setEditingFlag({ ...editingFlag, color: colorKey })} className={`w-5 h-5 rounded-full ${colorVal.bg} ${editingFlag.color === colorKey ? "ring-2 ring-offset-1 ring-primary" : ""}`} />
                            ))}
                          </div>
                        </div>
                      ) : (
                        <span className={`inline-block px-2.5 py-1 rounded text-xs font-semibold ${colors.bg} ${colors.text}`}>{flag.name}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        {isEditing ? (
                          <>
                            <Button size="sm" variant="default" className="h-7 px-2.5 text-xs" onClick={() => updateFlag.mutate({ id: flag.id, name: editingFlag.name, color: editingFlag.color })} disabled={updateFlag.isPending}>Save</Button>
                            <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => setEditingFlag(null)}>Cancel</Button>
                          </>
                        ) : (
                          <>
                            <Button size="sm" variant="default" className="h-7 px-2.5 text-xs bg-blue-500 hover:bg-blue-600" onClick={() => setEditingFlag({ id: flag.id, name: flag.name, color: flag.color })}>Edit</Button>
                            <Button size="sm" variant="destructive" className="h-7 px-2.5 text-xs" onClick={() => { if (confirm(`Remove flag "${flag.name}"? This will also remove it from all patients.`)) deleteFlag.mutate(flag.id); }}>Remove</Button>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-sm text-slate-500">
                      {flag.isGlobal ? "Copied to All practices" : `Copied from ${practices.find(p => p.id === flag.practiceId)?.name || "Practice"}`}
                      {flag.assignmentCount > 0 && <span className="text-xs text-slate-400 ml-2">({flag.assignmentCount} patients)</span>}
                    </td>
                  </tr>
                );
              })}
              {flags.length === 0 && (
                <tr><td colSpan={3} className="text-center py-8 text-sm text-slate-400">No flags created yet. Click "Add new Flag" to get started.</td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {showAddDialog && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center" onClick={() => setShowAddDialog(false)}>
          <Card className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-base">Add New Flag</CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div>
                <label className="text-sm font-medium text-slate-700 mb-1 block">Flag Name</label>
                <Input value={newFlagName} onChange={(e) => setNewFlagName(e.target.value)} placeholder="e.g. RPM Enrolled, Priority, etc." className="h-9" />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700 mb-1 block">Color</label>
                <div className="flex gap-2 flex-wrap">
                  {colorOptions.map(([colorKey, colorVal]) => (
                    <button key={colorKey} onClick={() => setNewFlagColor(colorKey)} className={`w-8 h-8 rounded-lg ${colorVal.bg} ${newFlagColor === colorKey ? "ring-2 ring-offset-2 ring-primary" : ""} flex items-center justify-center`}>
                      {newFlagColor === colorKey && <Check className={`w-4 h-4 ${colorVal.text}`} />}
                    </button>
                  ))}
                </div>
                <div className="mt-2">
                  <span className={`inline-block px-2.5 py-1 rounded text-xs font-semibold ${FLAG_COLOR_MAP[newFlagColor]?.bg} ${FLAG_COLOR_MAP[newFlagColor]?.text}`}>{newFlagName || "Preview"}</span>
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700 mb-1 block">Scope</label>
                <div className="flex gap-2">
                  <Button size="sm" variant={newFlagScope === "all" ? "default" : "outline"} onClick={() => { setNewFlagScope("all"); setNewFlagPracticeId(null); }} className="text-xs h-8">All Practices</Button>
                  <Button size="sm" variant={newFlagScope === "practice" ? "default" : "outline"} onClick={() => setNewFlagScope("practice")} className="text-xs h-8">Specific Practice</Button>
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {newFlagScope === "all" ? "✓ Recommended — this flag will be visible across all practice sites." : "This flag will only appear for the selected practice."}
                </p>
                {newFlagScope === "practice" && (
                  <select className="mt-2 w-full border rounded-md px-3 py-2 text-sm" value={newFlagPracticeId || ""} onChange={(e) => setNewFlagPracticeId(Number(e.target.value) || null)}>
                    <option value="">Select practice...</option>
                    {practices.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" size="sm" onClick={() => setShowAddDialog(false)}>Cancel</Button>
                <Button size="sm" disabled={!newFlagName.trim() || createFlag.isPending || (newFlagScope === "practice" && !newFlagPracticeId)} onClick={() => createFlag.mutate({ name: newFlagName.trim(), color: newFlagColor, isGlobal: newFlagScope === "all", practiceId: newFlagScope === "practice" ? newFlagPracticeId : null })}>
                  {createFlag.isPending ? "Creating..." : "Create Flag"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function StaffingTab({ practices, currentMonth, currentYear, lynkPracticeId, departmentsByPractice }: { practices: any[]; currentMonth: string; currentYear: number; lynkPracticeId: number | null; departmentsByPractice: Record<number, string[]> }) {
  const FTE_HOURS = 160;
  const MONTHS_LIST = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const MONTH_DISPLAY: Record<string, string> = {
    JAN: "January", FEB: "February", MAR: "March", APR: "April",
    MAY: "May", JUN: "June", JUL: "July", AUG: "August",
    SEP: "September", OCT: "October", NOV: "November", DEC: "December"
  };
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedPractice, setSelectedPractice] = useState<string>("all");
  const [expandedStaff, setExpandedStaff] = useState<Set<string>>(new Set());
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleValue, setEditRoleValue] = useState("");
  const [savingRole, setSavingRole] = useState(false);

  const queryClient = useQueryClient();

  const saveRoleOverride = async (staffTcId: string, staffName: string) => {
    if (!editRoleValue.trim()) return;
    setSavingRole(true);
    try {
      await adminFetch("/api/admin/staff-role-overrides", {
        method: "POST",
        body: JSON.stringify({ staffTcId, staffName, overrideRole: editRoleValue.trim() }),
      });
      setEditingRoleId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/staff-revenue"] });
    } catch (e) { console.error(e); }
    setSavingRole(false);
  };

  const lynkDepts = lynkPracticeId && departmentsByPractice[lynkPracticeId] ? departmentsByPractice[lynkPracticeId] : [];

  let queryParams = `month=${selectedMonth}&year=${selectedYear}`;
  if (selectedPractice !== "all") {
    if (selectedPractice.startsWith("dept:")) {
      queryParams += `&practiceId=${lynkPracticeId}&department=${encodeURIComponent(selectedPractice.slice(5))}`;
    } else {
      queryParams += `&practiceId=${selectedPractice}`;
    }
  }

  const billingQueryParams = selectedPractice !== "all" && !selectedPractice.startsWith("dept:")
    ? `month=${selectedMonth}&year=${selectedYear}&practiceId=${selectedPractice}`
    : `month=${selectedMonth}&year=${selectedYear}`;

  const { data, isLoading } = useQuery({
    queryKey: ["/api/admin/staff-revenue", selectedMonth, selectedYear, selectedPractice],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/staff-revenue?${queryParams}`);
      if (!res.ok) throw new Error("Failed to fetch staffing data");
      return res.json();
    },
  });

  const overallBillingQuery = useQuery({
    queryKey: ["/api/admin/staff-billing-analysis", "overall", selectedMonth, selectedYear, selectedPractice],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/staff-billing-analysis?${billingQueryParams}`);
      if (!res.ok) throw new Error("Failed to fetch billing analysis");
      return res.json();
    },
  });
  const overallBillingData = overallBillingQuery.data?.data;
  const overallStaffBillingMap = new Map<string, any>();
  if (overallBillingData?.staffBilling) {
    for (const sb of overallBillingData.staffBilling) {
      overallStaffBillingMap.set(sb.staffTcId, sb);
    }
  }

  const rows = data?.data || [];

  const otherPractices = practices.filter(p => p.id !== lynkPracticeId && p.status === "active");
  const practiceNameMap = new Map<number, string>();
  for (const p of practices) {
    if (p.id === lynkPracticeId) continue;
    practiceNameMap.set(p.id, p.name);
  }

  type PracticeBreakdown = { name: string; minutes: number; encounters: number; programs: Record<string, number>; revenueCents: number; claims: number };
  const normalizeStaffName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const staffMap = new Map<string, { id: string; name: string; role: string; totalMinutes: number; logCount: number; programs: Record<string, number>; revenueCents: number; estimatedClaims: number; practiceIds: Set<number>; departments: Set<string>; practiceBreakdown: Map<string, PracticeBreakdown>; staffTcIds: Set<string> }>();
  for (const r of rows) {
    const rawName = r.staffName || "Unknown";
    const cleanName = normalizeStaffName(rawName);
    const key = cleanName.toLowerCase();
    if (!staffMap.has(key)) {
      staffMap.set(key, { id: r.staffTcId || key, name: cleanName, role: r.staffRole || "Unknown", totalMinutes: 0, logCount: 0, programs: {}, revenueCents: 0, estimatedClaims: 0, practiceIds: new Set(), departments: new Set(), practiceBreakdown: new Map(), staffTcIds: new Set() });
    }
    const entry = staffMap.get(key)!;
    if (r.staffTcId) entry.staffTcIds.add(r.staffTcId);
    const mins = Number(r.totalMinutes) || 0;
    const logs = Number(r.logCount) || 0;
    const rev = Number(r.estimatedRevenueCents) || 0;
    const clms = Number(r.estimatedClaims) || 0;
    entry.totalMinutes += mins;
    entry.logCount += logs;
    entry.revenueCents += rev;
    entry.estimatedClaims += clms;
    entry.programs[r.programType] = (entry.programs[r.programType] || 0) + mins;
    if (r.practiceId) entry.practiceIds.add(r.practiceId);
    if (r.department && r.practiceId === lynkPracticeId) {
      entry.departments.add(r.department);
    }
    const practiceName = (r.department && r.practiceId === lynkPracticeId) ? r.department : (r.practiceId ? (practiceNameMap.get(r.practiceId) || "Unknown") : "Unknown");
    const pbKey = practiceName;
    if (!entry.practiceBreakdown.has(pbKey)) {
      entry.practiceBreakdown.set(pbKey, { name: practiceName, minutes: 0, encounters: 0, programs: {}, revenueCents: 0, claims: 0 });
    }
    const pb = entry.practiceBreakdown.get(pbKey)!;
    pb.minutes += mins;
    pb.encounters += logs;
    pb.revenueCents += rev;
    pb.claims += clms;
    pb.programs[r.programType] = (pb.programs[r.programType] || 0) + mins;
  }

  const staffList = Array.from(staffMap.values()).sort((a, b) => b.revenueCents - a.revenueCents);
  const toggleExpand = (id: string) => {
    setExpandedStaff(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const getOverallStaffBilling = (s: typeof staffList[0]) => {
    let totalBillable = 0;
    let totalUnbilled = 0;
    let found = false;
    for (const tcId of Array.from(s.staffTcIds)) {
      const sb = overallStaffBillingMap.get(tcId);
      if (sb) {
        totalBillable += sb.billableMinutes;
        totalUnbilled += sb.unbilledMinutes;
        found = true;
      }
    }
    if (!found) return null;
    return { billableMinutes: totalBillable, unbilledMinutes: totalUnbilled };
  };
  const totalMinutes = staffList.reduce((sum, s) => sum + s.totalMinutes, 0);
  const totalHours = Math.round(totalMinutes / 60 * 10) / 10;
  const totalBillableMinutes = staffList.reduce((sum, s) => {
    const sb = getOverallStaffBilling(s);
    return sum + (sb ? sb.billableMinutes : Math.min(s.estimatedClaims * 20, s.totalMinutes));
  }, 0);
  const totalBillableHours = Math.round(totalBillableMinutes / 60 * 10) / 10;
  const totalUnbilledMinutes = totalMinutes - totalBillableMinutes;
  const totalUnbilledHours = Math.round(totalUnbilledMinutes / 60 * 10) / 10;
  const totalBillablePct = totalMinutes > 0 ? Math.round((totalBillableMinutes / totalMinutes) * 100) : 0;
  const totalFTE = Math.round(totalHours / FTE_HOURS * 100) / 100;
  const totalLogs = staffList.reduce((sum, s) => sum + s.logCount, 0);
  const totalRevenue = staffList.reduce((sum, s) => sum + s.revenueCents, 0);
  const totalClaims = staffList.reduce((sum, s) => sum + s.estimatedClaims, 0);

  const roleMap = new Map<string, number>();
  for (const s of staffList) {
    roleMap.set(s.role, (roleMap.get(s.role) || 0) + s.totalMinutes);
  }
  const roleSummary = Array.from(roleMap.entries()).sort((a, b) => b[1] - a[1]);

  const exportCSV = () => {
    const header = "Staff Name,Role,Revenue,Claims,Total Hours,Billable Hours,Unbilled Hours,Billable %,FTE,Encounters,Practices,Programs\n";
    const csvRows = staffList.map(s => {
      const hours = Math.round(s.totalMinutes / 60 * 10) / 10;
      const sb = getOverallStaffBilling(s);
      const sBillableMins = sb ? sb.billableMinutes : Math.min(s.estimatedClaims * 20, s.totalMinutes);
      const billableHrs = Math.round(sBillableMins / 60 * 10) / 10;
      const unbilledHrs = Math.round((s.totalMinutes - sBillableMins) / 60 * 10) / 10;
      const billPct = s.totalMinutes > 0 ? Math.round((sBillableMins / s.totalMinutes) * 100) : 0;
      const fte = Math.round(hours / FTE_HOURS * 100) / 100;
      const rev = (s.revenueCents / 100).toFixed(2);
      const programs = Object.entries(s.programs).map(([k, v]) => `${k}: ${Math.round(v / 60 * 10) / 10}h`).join("; ");
      const nonLynk = Array.from(s.practiceIds).filter(id => id !== lynkPracticeId).map(id => practiceNameMap.get(id) || "").filter(Boolean);
      const depts = Array.from(s.departments);
      const allPracticeNames = [...nonLynk, ...depts].join("; ");
      return `"${s.name}","${s.role}",${rev},${s.estimatedClaims},${hours},${billableHrs},${unbilledHrs},${billPct}%,${fte},${s.logCount},"${allPracticeNames}","${programs}"`;
    });
    const blob = new Blob([header + csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `staffing-report-${selectedMonth}-${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const programColors: Record<string, string> = {
    CCM: "bg-blue-50 text-blue-700",
    BHI: "bg-purple-50 text-purple-700",
    RPM: "bg-emerald-50 text-emerald-700",
    RTM: "bg-teal-50 text-teal-700",
    PCM: "bg-orange-50 text-orange-700",
    APCM: "bg-rose-50 text-rose-700",
    AWV: "bg-cyan-50 text-cyan-700",
    TCM: "bg-amber-50 text-amber-700",
  };

  const avgHoursPerStaff = staffList.length > 0 ? Math.round(totalHours / staffList.length * 10) / 10 : 0;

  const enrollmentQuery = useQuery({
    queryKey: ["/api/admin/new-enrollments", selectedMonth, selectedYear, selectedPractice],
    queryFn: async () => {
      let params = `month=${selectedMonth}&year=${selectedYear}`;
      if (selectedPractice !== "all") {
        if (selectedPractice.startsWith("dept:")) {
          const dept = selectedPractice.replace("dept:", "");
          params += `&practiceId=${lynkPracticeId}&department=${encodeURIComponent(dept)}`;
        } else {
          params += `&practiceId=${selectedPractice}`;
        }
      }
      const res = await adminFetch(`/api/admin/new-enrollments?${params}`);
      if (!res.ok) throw new Error("Failed to fetch enrollment data");
      return res.json();
    },
  });

  const enrollmentData = enrollmentQuery.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <select className="border rounded px-3 py-1.5 text-sm" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}>
          {MONTHS_LIST.map(m => <option key={m} value={m}>{MONTH_DISPLAY[m]}</option>)}
        </select>
        <select className="border rounded px-3 py-1.5 text-sm" value={selectedYear} onChange={(e) => setSelectedYear(parseInt(e.target.value))}>
          {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <select className="border rounded px-3 py-1.5 text-sm" value={selectedPractice} onChange={(e) => setSelectedPractice(e.target.value)}>
          <option value="all">All Practices</option>
          {(() => {
            const regEntries = otherPractices.map(p => ({ type: "practice" as const, key: String(p.id), value: String(p.id), name: p.name }));
            const deptEntries = lynkDepts.map(dept => ({ type: "dept" as const, key: `dept:${dept}`, value: `dept:${dept}`, name: dept }));
            return [...regEntries, ...deptEntries].sort((a, b) => a.name.localeCompare(b.name)).map(e => (
              <option key={e.key} value={e.value}>{e.name}</option>
            ));
          })()}
        </select>
        <button onClick={exportCSV} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded hover:bg-slate-50">
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-6 w-6 border-2 border-blue-500 rounded-full border-t-transparent" />
          <span className="ml-2 text-sm text-slate-500">Loading staffing data...</span>
        </div>
      ) : staffList.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-slate-500">No staffing data for {MONTH_DISPLAY[selectedMonth]} {selectedYear}.</p>
            <p className="text-sm text-slate-400 mt-1">Run a ThoroughCare sync to populate this report.</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-9 gap-3">
            <Card className="bg-green-50 border-green-200 ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-green-600 uppercase tracking-widest font-bold">Total Revenue</p>
                <p className="text-4xl font-extrabold font-headline mt-1 text-green-700">${(totalRevenue / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</p>
              </CardContent>
            </Card>
            <Card className="bg-indigo-50 border-indigo-200 ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-indigo-600 uppercase tracking-widest font-bold">Total Claims</p>
                <p className="text-4xl font-extrabold font-headline mt-1 text-indigo-700">{totalClaims.toLocaleString()}</p>
              </CardContent>
            </Card>
            <Card className="ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">Active Staff</p>
                <p className="text-4xl font-extrabold font-headline mt-1">{staffList.length}</p>
              </CardContent>
            </Card>
            <Card className="ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">Total Hours</p>
                <p className="text-4xl font-extrabold font-headline mt-1">{totalHours.toLocaleString()}</p>
              </CardContent>
            </Card>
            <Card className="bg-emerald-50 border-emerald-200 ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-emerald-600 uppercase tracking-widest font-bold">Billable Hours</p>
                <p className="text-4xl font-extrabold font-headline mt-1 text-emerald-700">{totalBillableHours.toLocaleString()}</p>
              </CardContent>
            </Card>
            <Card className="bg-amber-50 border-amber-200 ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-amber-600 uppercase tracking-widest font-bold">Unbilled</p>
                <p className="text-4xl font-extrabold font-headline mt-1 text-amber-700">{totalUnbilledHours.toLocaleString()}</p>
              </CardContent>
            </Card>
            <Card className="ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">FTEs</p>
                <p className="text-4xl font-extrabold font-headline mt-1">{totalFTE}</p>
                <p className="text-xs text-slate-400">{FTE_HOURS}h/month</p>
              </CardContent>
            </Card>
            <Card className="ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">Avg Hours/Staff</p>
                <p className="text-4xl font-extrabold font-headline mt-1">{avgHoursPerStaff}</p>
              </CardContent>
            </Card>
            <Card className="ambient-shadow ghost-border">
              <CardContent className="pt-4 pb-3">
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">Total Encounters</p>
                <p className="text-4xl font-extrabold font-headline mt-1">{totalLogs.toLocaleString()}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-headline font-bold">Staff Detail — {MONTH_DISPLAY[selectedMonth]} {selectedYear}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-surface-container-low/50">
                      <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Staff Member</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Revenue</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Claims</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Hours</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-emerald-700">Billable</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-amber-700">Unbilled</th>
                      <th className="text-center py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Billable %</th>
                      <th className="text-center py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">FTE</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Encounters</th>
                      <th className="text-right py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">New Enrollments</th>
                      <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Practices</th>
                      <th className="text-left py-2 px-3 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Programs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffList.map((s, i) => {
                      const hours = Math.round(s.totalMinutes / 60 * 10) / 10;
                      const sSb = getOverallStaffBilling(s);
                      const sBillableMins = sSb ? sSb.billableMinutes : Math.min(s.estimatedClaims * 20, s.totalMinutes);
                      const sBillableHrs = Math.round(sBillableMins / 60 * 10) / 10;
                      const sUnbilledHrs = Math.round((s.totalMinutes - sBillableMins) / 60 * 10) / 10;
                      const sBillablePct = s.totalMinutes > 0 ? Math.round((sBillableMins / s.totalMinutes) * 100) : 0;
                      const fte = Math.round(hours / FTE_HOURS * 100) / 100;
                      const rev = s.revenueCents / 100;
                      const nonLynkPractices = Array.from(s.practiceIds).filter(id => id !== lynkPracticeId).map(id => practiceNameMap.get(id) || "").filter(Boolean);
                      const deptNames = Array.from(s.departments);
                      const practiceNames = [...nonLynkPractices, ...deptNames].join(", ");
                      const isExpanded = expandedStaff.has(s.id);
                      const breakdowns = Array.from(s.practiceBreakdown.values()).sort((a, b) => b.revenueCents - a.revenueCents);
                      const hasMultiple = breakdowns.length > 1;
                      return (
                        <Fragment key={s.id}>
                        <tr className={`hover:bg-surface-container-low transition-colors ${hasMultiple ? "cursor-pointer" : ""} ${isExpanded ? "bg-blue-50/50" : ""}`} onClick={() => hasMultiple && toggleExpand(s.id)}>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              {hasMultiple ? (
                                isExpanded ? <ChevronUp className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                              ) : <span className="w-3.5" />}
                              <span className="font-medium">{s.name}</span>
                              {editingRoleId === s.id ? (
                                <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    className="border rounded px-1.5 py-0.5 text-xs w-32"
                                    value={editRoleValue}
                                    onChange={(e) => setEditRoleValue(e.target.value)}
                                    onKeyDown={(e) => e.key === "Enter" && saveRoleOverride(s.id, s.name)}
                                    autoFocus
                                  />
                                  <button onClick={() => saveRoleOverride(s.id, s.name)} disabled={savingRole} className="text-green-600 hover:text-green-800">
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button onClick={() => setEditingRoleId(null)} className="text-slate-400 hover:text-slate-600 text-xs">✕</button>
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400 group/role flex items-center gap-0.5">
                                  {s.role}
                                  <button onClick={(e) => { e.stopPropagation(); setEditingRoleId(s.id); setEditRoleValue(s.role); }} className="opacity-0 group-hover/role:opacity-100 text-slate-300 hover:text-blue-500 transition-opacity">
                                    <Pencil className="h-2.5 w-2.5" />
                                  </button>
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums font-medium text-green-700">${rev.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{s.estimatedClaims.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{hours.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-emerald-700">{sBillableHrs.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right tabular-nums text-amber-700">{sUnbilledHrs.toLocaleString()}</td>
                          <td className="py-2 px-3 text-center">
                            <div className="flex items-center gap-1.5 justify-center">
                              <div className="w-12 h-2 bg-slate-200 rounded-full overflow-hidden">
                                <div className={`h-full rounded-full ${sBillablePct >= 70 ? "bg-emerald-500" : sBillablePct >= 50 ? "bg-amber-500" : "bg-red-400"}`} style={{ width: `${Math.min(100, sBillablePct)}%` }} />
                              </div>
                              <span className={`text-xs font-medium ${sBillablePct >= 70 ? "text-emerald-700" : sBillablePct >= 50 ? "text-amber-700" : "text-red-600"}`}>{sBillablePct}%</span>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                              fte >= 1 ? "bg-green-100 text-green-700" : fte >= 0.5 ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"
                            }`}>{fte.toFixed(2)}</span>
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">{s.logCount.toLocaleString()}</td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {s.role === "Enrollment Specialist" && enrollmentData?.totalNewEnrollments != null ? (
                              <span className="px-2 py-0.5 rounded text-xs font-bold bg-blue-100 text-blue-700">
                                +{enrollmentData.totalNewEnrollments}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-xs text-slate-600 max-w-[200px]" title={practiceNames}>
                            <div className="truncate">{practiceNames || "—"}</div>
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex flex-wrap gap-1">
                              {Object.entries(s.programs).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                                <span key={prog} className={`px-1.5 py-0.5 rounded text-xs font-medium ${programColors[prog] || "bg-slate-50 text-slate-700"}`}>
                                  {prog}: {Math.round(mins / 60 * 10) / 10}h
                                </span>
                              ))}
                            </div>
                          </td>
                        </tr>
                        {isExpanded && breakdowns.map((pb, j) => {
                          const pbHours = Math.round(pb.minutes / 60 * 10) / 10;
                          const pbRev = pb.revenueCents / 100;
                          const pbBillableMins = Math.min(pb.claims * 20, pb.minutes);
                          const pbBillableHrs = Math.round(pbBillableMins / 60 * 10) / 10;
                          const pbUnbilledHrs = Math.round((pb.minutes - pbBillableMins) / 60 * 10) / 10;
                          const pbBillablePct = pb.minutes > 0 ? Math.round((pbBillableMins / pb.minutes) * 100) : 0;
                          const pbEnrollments = s.role === "Enrollment Specialist" && enrollmentData?.deltas
                            ? enrollmentData.deltas.filter((d: any) => d.practiceName === pb.name && d.newEnrollments > 0).reduce((sum: number, d: any) => sum + d.newEnrollments, 0)
                            : 0;
                          return (
                            <tr key={`${i}-${j}`} className="border-b bg-slate-50/80">
                              <td className="py-1.5 px-3 pl-10">
                                <span className="text-xs text-slate-500 font-medium">{pb.name}</span>
                              </td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-xs text-green-600">${pbRev.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-xs text-slate-600">{pb.claims.toLocaleString()}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-xs text-slate-600">{pbHours.toLocaleString()}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-xs text-emerald-600">{pbBillableHrs.toLocaleString()}</td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-xs text-amber-600">{pbUnbilledHrs.toLocaleString()}</td>
                              <td className="py-1.5 px-3 text-center text-xs text-slate-500">{pbBillablePct}%</td>
                              <td className="py-1.5 px-3 text-center text-xs text-slate-400">—</td>
                              <td className="py-1.5 px-3 text-right tabular-nums text-xs text-slate-600">{pb.encounters.toLocaleString()}</td>
                              <td className="py-1.5 px-3 text-right">
                                {pbEnrollments > 0 ? (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">+{pbEnrollments}</span>
                                ) : <span className="text-slate-300 text-xs">—</span>}
                              </td>
                              <td className="py-1.5 px-3"></td>
                              <td className="py-1.5 px-3">
                                <div className="flex flex-wrap gap-1">
                                  {Object.entries(pb.programs).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                                    <span key={prog} className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${programColors[prog] || "bg-slate-50 text-slate-700"}`}>
                                      {prog}: {Math.round(mins / 60 * 10) / 10}h
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold">
                      <td className="py-2 px-3">Total ({staffList.length} staff)</td>
                      <td className="py-2 px-3 text-right text-green-700">${(totalRevenue / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                      <td className="py-2 px-3 text-right">{totalClaims.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right">{totalHours.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right text-emerald-700">{totalBillableHours.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right text-amber-700">{totalUnbilledHours.toLocaleString()}</td>
                      <td className="py-2 px-3 text-center">
                        <span className={`text-xs font-medium ${totalBillablePct >= 70 ? "text-emerald-700" : totalBillablePct >= 50 ? "text-amber-700" : "text-red-600"}`}>{totalBillablePct}%</span>
                      </td>
                      <td className="py-2 px-3 text-center">{totalFTE.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right">{totalLogs.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right">
                        {enrollmentData?.totalNewEnrollments != null && enrollmentData.totalNewEnrollments > 0 ? (
                          <span className="font-bold text-blue-700">+{enrollmentData.totalNewEnrollments}</span>
                        ) : ""}
                      </td>
                      <td className="py-2 px-3"></td>
                      <td className="py-2 px-3"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>

          {enrollmentData && (
            <Card className="border-blue-200">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    Enrollment Specialist Report — {MONTH_DISPLAY[selectedMonth]} {selectedYear}
                  </CardTitle>
                  {enrollmentData.enrollmentSpecialist && (
                    <span className="text-sm font-medium text-blue-700 bg-blue-50 px-2.5 py-1 rounded">
                      {enrollmentData.enrollmentSpecialist.staffName}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
                  <div className="bg-blue-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-blue-600">New Enrollments</p>
                    <p className="text-2xl font-bold text-blue-700">{enrollmentData.totalNewEnrollments}</p>
                    <p className="text-[10px] text-blue-500">vs {MONTH_DISPLAY[enrollmentData.previousMonth]} {enrollmentData.previousYear}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-slate-500">Total Enrolled</p>
                    <p className="text-2xl font-bold">{enrollmentData.deltas?.reduce((s: number, d: any) => s + d.currentEnrolled, 0).toLocaleString()}</p>
                  </div>
                  <div className="bg-slate-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-slate-500">Programs with Growth</p>
                    <p className="text-2xl font-bold">{enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).length}</p>
                  </div>
                </div>
                {enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-blue-50/50">
                          <th className="text-left py-2 px-3 font-medium">Practice</th>
                          <th className="text-left py-2 px-3 font-medium">Program</th>
                          <th className="text-right py-2 px-3 font-medium">New</th>
                          <th className="text-right py-2 px-3 font-medium">Previous</th>
                          <th className="text-right py-2 px-3 font-medium">Current</th>
                          <th className="text-right py-2 px-3 font-medium">Growth</th>
                        </tr>
                      </thead>
                      <tbody>
                        {enrollmentData.deltas?.filter((d: any) => d.newEnrollments > 0).map((d: any, i: number) => (
                          <tr key={i} className="border-b hover:bg-blue-50/30">
                            <td className="py-1.5 px-3 font-medium">{d.practiceName}</td>
                            <td className="py-1.5 px-3">
                              <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${programColors[d.programType] || "bg-slate-50 text-slate-700"}`}>
                                {d.programType}
                              </span>
                            </td>
                            <td className="py-1.5 px-3 text-right font-bold text-blue-700">+{d.newEnrollments}</td>
                            <td className="py-1.5 px-3 text-right tabular-nums text-slate-500">{d.previousEnrolled.toLocaleString()}</td>
                            <td className="py-1.5 px-3 text-right tabular-nums">{d.currentEnrolled.toLocaleString()}</td>
                            <td className="py-1.5 px-3 text-right text-xs text-green-600">
                              {d.previousEnrolled > 0 ? `+${((d.newEnrollments / d.previousEnrolled) * 100).toFixed(1)}%` : "New"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-blue-50 font-bold">
                          <td className="py-2 px-3" colSpan={2}>Total New Enrollments</td>
                          <td className="py-2 px-3 text-right text-blue-700">+{enrollmentData.totalNewEnrollments}</td>
                          <td className="py-2 px-3" colSpan={3}></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500 text-center py-4">No new enrollments this month compared to the previous month.</p>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function BillingExportCard() {
  const now = new Date();
  const [exportMonth, setExportMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const res = await adminFetch(`/api/clinical/billing-export?month=${exportMonth}`);
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      const rows = data.rows as any[];
      if (rows.length === 0) { alert("No billable patients found for this month."); return; }

      const headers = ["Patient Name", "MRN", "Program", "Month", "Minutes Logged", "CPT Code", "Description", "Claim Rate ($)", "Invoice Rate ($)"];
      const csvRows = [headers.join(","), ...rows.map((r: any) =>
        [r.patientName, r.mrn, r.program, r.month, r.minutesLogged, r.cptCode, `"${r.description}"`, r.claimRate, r.invoiceRate].join(",")
      )];
      const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `billing-export-${exportMonth}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert("Export failed: " + e.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
      <div>
        <p className="text-xs font-medium text-slate-600 mb-0.5">Monthly Billing Export</p>
        <p className="text-[11px] text-slate-400">Download per-patient CPT code and revenue summary as CSV</p>
      </div>
      <div className="ml-auto flex items-center gap-2 shrink-0">
        <input
          type="month"
          value={exportMonth}
          onChange={e => setExportMonth(e.target.value)}
          className="border rounded px-2 py-1 text-sm text-slate-700"
        />
        <button
          onClick={handleExport}
          disabled={exporting}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded font-medium disabled:opacity-50"
        >
          {exporting ? "Exporting..." : "Export CSV"}
        </button>
      </div>
    </div>
  );
}

function InvoicesTab() {
  const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const MONTH_DISPLAY: Record<string, string> = {
    JAN: "January", FEB: "February", MAR: "March", APR: "April",
    MAY: "May", JUN: "June", JUL: "July", AUG: "August",
    SEP: "September", OCT: "October", NOV: "November", DEC: "December"
  };
  const now = new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [genMonth, setGenMonth] = useState(MONTHS[prevMonth.getMonth()]);
  const [genYear, setGenYear] = useState(prevMonth.getFullYear());
  const [invoiceList, setInvoiceList] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [lineItems, setLineItems] = useState<any[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadInvoices = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      const res = await adminFetch(`/api/admin/invoices?${params}`);
      const data = await res.json();
      if (data.success) setInvoiceList(data.invoices);
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  useEffect(() => { loadInvoices(); }, [statusFilter]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await adminFetch("/api/admin/invoices/generate", {
        method: "POST",
        body: JSON.stringify({ month: genMonth, year: genYear }),
      });
      const data = await res.json();
      if (data.success) {
        loadInvoices();
      }
    } catch (e) { console.error(e); }
    setGenerating(false);
  };

  const viewInvoice = async (id: number) => {
    setDetailLoading(true);
    try {
      const res = await adminFetch(`/api/admin/invoices/${id}`);
      const data = await res.json();
      if (data.success) {
        setSelectedInvoice(data.invoice);
        setLineItems(data.lineItems);
      }
    } catch (e) { console.error(e); }
    setDetailLoading(false);
  };

  const updateStatus = async (id: number, status: string) => {
    try {
      const res = await adminFetch(`/api/admin/invoices/${id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedInvoice(data.invoice);
        loadInvoices();
      }
    } catch (e) { console.error(e); }
  };

  const deleteInvoice = async (id: number) => {
    if (!confirm("Delete this invoice? This cannot be undone.")) return;
    try {
      await adminFetch(`/api/admin/invoices/${id}`, { method: "DELETE" });
      setSelectedInvoice(null);
      loadInvoices();
    } catch (e) { console.error(e); }
  };

  const statusBadge = (status: string) => {
    const styles: Record<string, string> = {
      pending_review: "bg-amber-100 text-amber-700",
      approved: "bg-green-100 text-green-700",
      rejected: "bg-red-100 text-red-700",
      sent: "bg-blue-100 text-blue-700",
      paid: "bg-emerald-100 text-emerald-700",
    };
    const labels: Record<string, string> = {
      pending_review: "Pending Review",
      approved: "Approved",
      rejected: "Rejected",
      sent: "Sent",
      paid: "Paid",
    };
    return (
      <span className={`px-2 py-0.5 rounded text-xs font-medium ${styles[status] || "bg-slate-100 text-slate-600"}`}>
        {labels[status] || status}
      </span>
    );
  };

  const formatCurrency = (cents: number) => {
    return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const programBadge = (program: string) => {
    const colors: Record<string, string> = {
      CCM: "bg-blue-100 text-blue-700",
      RPM: "bg-purple-100 text-purple-700",
      BHI: "bg-pink-100 text-pink-700",
      PCM: "bg-cyan-100 text-cyan-700",
      RTM: "bg-teal-100 text-teal-700",
      APCM: "bg-indigo-100 text-indigo-700",
      AWV: "bg-orange-100 text-orange-700",
      TCM: "bg-rose-100 text-rose-700",
    };
    return <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${colors[program] || "bg-slate-100 text-slate-600"}`}>{program}</span>;
  };

  if (selectedInvoice) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setSelectedInvoice(null)}>
            <ChevronLeft className="w-4 h-4 mr-1" /> Back to Invoices
          </Button>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg">{selectedInvoice.invoiceNumber}</CardTitle>
                <p className="text-sm text-slate-500 mt-1">{selectedInvoice.practiceName} — {MONTH_DISPLAY[selectedInvoice.month]} {selectedInvoice.year}</p>
              </div>
              <div className="flex items-center gap-2">
                {statusBadge(selectedInvoice.status)}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-4 mb-6">
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-xs text-slate-500">Total Amount</p>
                <p className="text-xl font-bold text-slate-800">{formatCurrency(selectedInvoice.totalAmountCents)}</p>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-xs text-slate-500">Total Claims</p>
                <p className="text-xl font-bold text-slate-800">{selectedInvoice.totalClaims}</p>
              </div>
              <div className="bg-slate-50 rounded-lg p-3">
                <p className="text-xs text-slate-500">Generated</p>
                <p className="text-sm font-medium text-slate-800">{new Date(selectedInvoice.generatedAt).toLocaleDateString()}</p>
              </div>
            </div>

            <h3 className="text-sm font-semibold text-slate-700 mb-3">Line Items</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-50">
                    <th className="text-left py-2 px-3 font-medium">Program</th>
                    <th className="text-left py-2 px-3 font-medium">CPT Code</th>
                    <th className="text-left py-2 px-3 font-medium">Description</th>
                    <th className="text-right py-2 px-3 font-medium">Claims</th>
                    <th className="text-right py-2 px-3 font-medium">Rate</th>
                    <th className="text-right py-2 px-3 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((li: any) => (
                    <tr key={li.id} className="border-b hover:bg-slate-50">
                      <td className="py-2 px-3">{programBadge(li.programType)}</td>
                      <td className="py-2 px-3 font-mono text-xs">{li.cptCode}</td>
                      <td className="py-2 px-3 text-slate-600 text-xs">{li.description || "—"}</td>
                      <td className="py-2 px-3 text-right">{li.claimCount}</td>
                      <td className="py-2 px-3 text-right">{formatCurrency(li.rateCents)}</td>
                      <td className="py-2 px-3 text-right font-medium">{formatCurrency(li.totalCents)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 font-semibold">
                    <td colSpan={3} className="py-2 px-3">Total</td>
                    <td className="py-2 px-3 text-right">{selectedInvoice.totalClaims}</td>
                    <td className="py-2 px-3"></td>
                    <td className="py-2 px-3 text-right">{formatCurrency(selectedInvoice.totalAmountCents)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {selectedInvoice.notes && (
              <div className="mt-4 p-3 bg-slate-50 rounded-lg">
                <p className="text-xs text-slate-500 mb-1">Notes</p>
                <p className="text-sm text-slate-700">{selectedInvoice.notes}</p>
              </div>
            )}

            <div className="flex items-center gap-2 mt-6 pt-4 border-t">
              {selectedInvoice.status === "pending_review" && (
                <>
                  <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => updateStatus(selectedInvoice.id, "approved")}>
                    <CircleCheck className="w-4 h-4 mr-1" /> Approve
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => updateStatus(selectedInvoice.id, "rejected")}>
                    <CircleX className="w-4 h-4 mr-1" /> Reject
                  </Button>
                </>
              )}
              {selectedInvoice.status === "approved" && (
                <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => updateStatus(selectedInvoice.id, "sent")}>
                  <Mail className="w-4 h-4 mr-1" /> Mark as Sent
                </Button>
              )}
              {selectedInvoice.status === "sent" && (
                <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={() => updateStatus(selectedInvoice.id, "paid")}>
                  <DollarSign className="w-4 h-4 mr-1" /> Mark as Paid
                </Button>
              )}
              {(selectedInvoice.status === "pending_review" || selectedInvoice.status === "rejected") && (
                <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700 ml-auto" onClick={() => deleteInvoice(selectedInvoice.id)}>
                  <Trash2 className="w-4 h-4 mr-1" /> Delete
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Generate Invoices</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-3">
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Month</label>
              <select className="border rounded px-3 py-1.5 text-sm" value={genMonth} onChange={(e) => setGenMonth(e.target.value)}>
                {MONTHS.map(m => <option key={m} value={m}>{MONTH_DISPLAY[m]}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 mb-1 block">Year</label>
              <select className="border rounded px-3 py-1.5 text-sm" value={genYear} onChange={(e) => setGenYear(parseInt(e.target.value))}>
                {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <Button size="sm" onClick={handleGenerate} disabled={generating}>
              {generating ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <FileCheck className="w-4 h-4 mr-1" />}
              {generating ? "Generating..." : "Generate Invoices"}
            </Button>
          </div>
          <p className="text-xs text-slate-400 mt-2">Generates one invoice per practice using each practice's custom billing rates (set in the Practices tab). All practices will get an invoice. Existing invoices for a practice/month will be skipped.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Invoices</CardTitle>
            <div className="flex items-center gap-2">
              <select className="border rounded px-2 py-1 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Statuses</option>
                <option value="pending_review">Pending Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid</option>
              </select>
              <Button variant="ghost" size="sm" onClick={loadInvoices}>
                <RefreshCw className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : invoiceList.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">No invoices found. Use the generator above to create invoices from billing data.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-50">
                    <th className="text-left py-2 px-3 font-medium">Invoice #</th>
                    <th className="text-left py-2 px-3 font-medium">Practice</th>
                    <th className="text-left py-2 px-3 font-medium">Period</th>
                    <th className="text-right py-2 px-3 font-medium">Claims</th>
                    <th className="text-right py-2 px-3 font-medium">Amount</th>
                    <th className="text-center py-2 px-3 font-medium">Status</th>
                    <th className="text-center py-2 px-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceList.map((inv: any) => (
                    <tr key={inv.id} className="border-b hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono text-xs">{inv.invoiceNumber}</td>
                      <td className="py-2 px-3 font-medium">{inv.practiceName}</td>
                      <td className="py-2 px-3 text-slate-600">{MONTH_DISPLAY[inv.month]} {inv.year}</td>
                      <td className="py-2 px-3 text-right">{inv.totalClaims}</td>
                      <td className="py-2 px-3 text-right font-medium">{formatCurrency(inv.totalAmountCents)}</td>
                      <td className="py-2 px-3 text-center">{statusBadge(inv.status)}</td>
                      <td className="py-2 px-3 text-center">
                        <Button variant="ghost" size="sm" onClick={() => viewInvoice(inv.id)}>
                          <Eye className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BillingCodesTab() {
  const [codes, setCodes] = useState<CptBillingCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState(2026);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValues, setEditValues] = useState<{ code: string; description: string; rateCents: number; program: string }>({ code: "", description: "", rateCents: 0, program: "" });
  const [adding, setAdding] = useState(false);
  const [newCode, setNewCode] = useState({ code: "", description: "", program: "CCM", rateCents: 0 });
  const [saving, setSaving] = useState(false);

  const fetchCodes = async () => {
    setLoading(true);
    try {
      const res = await adminFetch(`/api/admin/billing-codes?year=${selectedYear}`);
      const data = await res.json();
      if (data.success) setCodes(data.codes);
    } catch (err) {
      console.error("Failed to fetch billing codes:", err);
    }
    setLoading(false);
  };

  useEffect(() => { fetchCodes(); }, [selectedYear]);

  const startEdit = (code: CptBillingCode) => {
    setEditingId(code.id);
    setEditValues({ code: code.code, description: code.description, rateCents: code.rateCents, program: code.program });
  };

  const cancelEdit = () => { setEditingId(null); };

  const saveEdit = async () => {
    if (!editingId) return;
    setSaving(true);
    try {
      const res = await adminFetch(`/api/admin/billing-codes/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editValues),
      });
      const data = await res.json();
      if (data.success) {
        setCodes(prev => prev.map(c => c.id === editingId ? data.code : c));
        setEditingId(null);
      }
    } catch (err) {
      console.error("Failed to update billing code:", err);
    }
    setSaving(false);
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this billing code?")) return;
    try {
      const res = await adminFetch(`/api/admin/billing-codes/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) setCodes(prev => prev.filter(c => c.id !== id));
    } catch (err) {
      console.error("Failed to delete billing code:", err);
    }
  };

  const handleAdd = async () => {
    if (!newCode.code || !newCode.description || newCode.rateCents <= 0) return;
    setSaving(true);
    try {
      const res = await adminFetch("/api/admin/billing-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newCode, effectiveYear: selectedYear, state: "MS", isActive: 1 }),
      });
      const data = await res.json();
      if (data.success) {
        setCodes(prev => [...prev, data.code]);
        setNewCode({ code: "", description: "", program: "CCM", rateCents: 0 });
        setAdding(false);
      }
    } catch (err) {
      console.error("Failed to add billing code:", err);
    }
    setSaving(false);
  };

  const groupedByProgram = PROGRAM_ORDER.reduce((acc, prog) => {
    const programCodes = codes.filter(c => c.program === prog);
    if (programCodes.length > 0) acc[prog] = programCodes;
    return acc;
  }, {} as Record<string, CptBillingCode[]>);

  const otherCodes = codes.filter(c => !PROGRAM_ORDER.includes(c.program));
  if (otherCodes.length > 0) groupedByProgram["Other"] = otherCodes;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <CardTitle className="text-base">Medicare Fee Schedule Rates — Mississippi</CardTitle>
              <p className="text-sm text-slate-500 mt-1">Manage CPT billing codes and reimbursement rates used for revenue calculations</p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                className="border rounded px-3 py-1.5 text-sm bg-white"
              >
                {[2024, 2025, 2026, 2027].map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <Button size="sm" onClick={() => setAdding(true)} className="gap-1">
                <Plus className="w-4 h-4" /> Add Code
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
            </div>
          ) : codes.length === 0 ? (
            <div className="text-center py-8 text-slate-500">
              <Receipt className="w-10 h-10 mx-auto mb-2 text-slate-300" />
              <p>No billing codes found for {selectedYear}</p>
              <p className="text-xs mt-1">Add codes or switch to a different year</p>
            </div>
          ) : (
            <div className="space-y-6">
              {adding && (
                <div className="border rounded-lg p-4 bg-blue-50 border-blue-200">
                  <h4 className="font-medium text-sm mb-3">Add New Billing Code</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <input
                      placeholder="CPT Code (e.g. 99490)"
                      value={newCode.code}
                      onChange={(e) => setNewCode(p => ({ ...p, code: e.target.value }))}
                      className="border rounded px-3 py-1.5 text-sm"
                    />
                    <input
                      placeholder="Description"
                      value={newCode.description}
                      onChange={(e) => setNewCode(p => ({ ...p, description: e.target.value }))}
                      className="border rounded px-3 py-1.5 text-sm lg:col-span-2"
                    />
                    <select
                      value={newCode.program}
                      onChange={(e) => setNewCode(p => ({ ...p, program: e.target.value }))}
                      className="border rounded px-3 py-1.5 text-sm bg-white"
                    >
                      {PROGRAM_ORDER.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                    <div className="flex items-center gap-1">
                      <span className="text-sm text-slate-500">$</span>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Rate"
                        value={newCode.rateCents ? (newCode.rateCents / 100).toFixed(2) : ""}
                        onChange={(e) => setNewCode(p => ({ ...p, rateCents: Math.round(parseFloat(e.target.value || "0") * 100) }))}
                        className="border rounded px-3 py-1.5 text-sm w-full"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <Button size="sm" onClick={handleAdd} disabled={saving}>
                      {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
                  </div>
                </div>
              )}

              {Object.entries(groupedByProgram).map(([program, programCodes]) => (
                <div key={program} className="border rounded-lg overflow-hidden">
                  <div className={`px-4 py-2.5 font-medium text-sm border-b ${PROGRAM_COLORS[program] || "bg-slate-50 text-slate-700 border-slate-200"}`}>
                    {program === "CCM" && "CCM — Chronic Care Management"}
                    {program === "RPM" && "RPM — Remote Patient Monitoring"}
                    {program === "BHI" && "BHI — Behavioral Health Integration"}
                    {program === "PCM" && "PCM — Principal Care Management"}
                    {program === "RTM" && "RTM — Remote Therapeutic Monitoring"}
                    {program === "APCM" && "APCM — Advanced Primary Care Management"}
                    {program === "AWV" && "AWV — Annual Wellness Visit"}
                    {program === "TCM" && "TCM — Transitional Care Management"}
                    {!["CCM","RPM","BHI","PCM","RTM","APCM","AWV","TCM"].includes(program) && program}
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b">
                        <th className="text-left py-2 px-4 font-medium w-24">CPT Code</th>
                        <th className="text-left py-2 px-4 font-medium">Description</th>
                        <th className="text-right py-2 px-4 font-medium w-32">{selectedYear} Rate</th>
                        <th className="text-right py-2 px-4 font-medium w-24">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {programCodes.map((c) => (
                        <tr key={c.id} className="border-b last:border-b-0 hover:bg-slate-50">
                          {editingId === c.id ? (
                            <>
                              <td className="py-2 px-4">
                                <input
                                  value={editValues.code}
                                  onChange={(e) => setEditValues(p => ({ ...p, code: e.target.value }))}
                                  className="border rounded px-2 py-1 text-sm w-full"
                                />
                              </td>
                              <td className="py-2 px-4">
                                <input
                                  value={editValues.description}
                                  onChange={(e) => setEditValues(p => ({ ...p, description: e.target.value }))}
                                  className="border rounded px-2 py-1 text-sm w-full"
                                />
                              </td>
                              <td className="py-2 px-4 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <span className="text-slate-500">$</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={(editValues.rateCents / 100).toFixed(2)}
                                    onChange={(e) => setEditValues(p => ({ ...p, rateCents: Math.round(parseFloat(e.target.value || "0") * 100) }))}
                                    className="border rounded px-2 py-1 text-sm w-24 text-right"
                                  />
                                </div>
                              </td>
                              <td className="py-2 px-4 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button size="sm" variant="ghost" onClick={saveEdit} disabled={saving} className="h-7 w-7 p-0">
                                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-green-600" />}
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={cancelEdit} className="h-7 w-7 p-0">
                                    <X className="w-3.5 h-3.5 text-slate-400" />
                                  </Button>
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-2 px-4 font-mono font-medium text-slate-700">{c.code}</td>
                              <td className="py-2 px-4 text-slate-600">{c.description}</td>
                              <td className="py-2 px-4 text-right font-medium">${(c.rateCents / 100).toFixed(2)}</td>
                              <td className="py-2 px-4 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button size="sm" variant="ghost" onClick={() => startEdit(c)} className="h-7 w-7 p-0">
                                    <Pencil className="w-3.5 h-3.5 text-slate-400 hover:text-blue-600" />
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => handleDelete(c.id)} className="h-7 w-7 p-0">
                                    <Trash2 className="w-3.5 h-3.5 text-slate-400 hover:text-red-600" />
                                  </Button>
                                </div>
                              </td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardContent className="py-4">
          <p className="text-xs text-slate-400">
            Rates shown are Mississippi Physician Fee Schedule rates. These rates are used to calculate estimated revenue from ThoroughCare claims data.
            Update rates annually when new CMS fee schedules are released.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

const US_GEO_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/states-10m.json";

const FIPS_TO_STATE: Record<string, string> = {
  "01":"AL","02":"AK","04":"AZ","05":"AR","06":"CA","08":"CO","09":"CT","10":"DE",
  "11":"DC","12":"FL","13":"GA","15":"HI","16":"ID","17":"IL","18":"IN","19":"IA",
  "20":"KS","21":"KY","22":"LA","23":"ME","24":"MD","25":"MA","26":"MI","27":"MN",
  "28":"MS","29":"MO","30":"MT","31":"NE","32":"NV","33":"NH","34":"NJ","35":"NM",
  "36":"NY","37":"NC","38":"ND","39":"OH","40":"OK","41":"OR","42":"PA","44":"RI",
  "45":"SC","46":"SD","47":"TN","48":"TX","49":"UT","50":"VT","51":"VA","53":"WA",
  "54":"WV","55":"WI","56":"WY",
};

const STATE_NAMES: Record<string, string> = {
  AL:"Alabama", AK:"Alaska", AZ:"Arizona", AR:"Arkansas", CA:"California",
  CO:"Colorado", CT:"Connecticut", DE:"Delaware", DC:"D.C.", FL:"Florida",
  GA:"Georgia", HI:"Hawaii", ID:"Idaho", IL:"Illinois", IN:"Indiana",
  IA:"Iowa", KS:"Kansas", KY:"Kentucky", LA:"Louisiana", ME:"Maine",
  MD:"Maryland", MA:"Massachusetts", MI:"Michigan", MN:"Minnesota",
  MS:"Mississippi", MO:"Missouri", MT:"Montana", NE:"Nebraska", NV:"Nevada",
  NH:"New Hampshire", NJ:"New Jersey", NM:"New Mexico", NY:"New York",
  NC:"North Carolina", ND:"North Dakota", OH:"Ohio", OK:"Oklahoma",
  OR:"Oregon", PA:"Pennsylvania", RI:"Rhode Island", SC:"South Carolina",
  SD:"South Dakota", TN:"Tennessee", TX:"Texas", UT:"Utah", VT:"Vermont",
  VA:"Virginia", WA:"Washington", WV:"West Virginia", WI:"Wisconsin", WY:"Wyoming",
};

const COUNTIES_GEO_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json";

const STATE_FIPS: Record<string, string> = {
  AL:"01", AK:"02", AZ:"04", AR:"05", CA:"06", CO:"08", CT:"09", DE:"10",
  DC:"11", FL:"12", GA:"13", HI:"15", ID:"16", IL:"17", IN:"18", IA:"19",
  KS:"20", KY:"21", LA:"22", ME:"23", MD:"24", MA:"25", MI:"26", MN:"27",
  MS:"28", MO:"29", MT:"30", NE:"31", NV:"32", NH:"33", NJ:"34", NM:"35",
  NY:"36", NC:"37", ND:"38", OH:"39", OK:"40", OR:"41", PA:"42", RI:"44",
  SC:"45", SD:"46", TN:"47", TX:"48", UT:"49", VT:"50", VA:"51",
  WA:"53", WV:"54", WI:"55", WY:"56",
};

const STATE_MAP_CONFIG: Record<string, { center: [number, number]; scale: number }> = {
  AL: { center: [-86.79, 32.79], scale: 5000 }, AK: { center: [-153.0, 64.2], scale: 800 },
  AZ: { center: [-111.09, 34.05], scale: 3500 }, AR: { center: [-92.37, 34.97], scale: 5000 },
  CA: { center: [-119.68, 37.17], scale: 2000 }, CO: { center: [-105.55, 39.11], scale: 3500 },
  CT: { center: [-72.72, 41.60], scale: 12000 }, DE: { center: [-75.50, 38.99], scale: 14000 },
  FL: { center: [-81.52, 27.99], scale: 3500 }, GA: { center: [-83.44, 32.64], scale: 4500 },
  HI: { center: [-155.5, 20.3], scale: 2500 }, ID: { center: [-114.48, 44.24], scale: 3000 },
  IL: { center: [-89.20, 40.35], scale: 4000 }, IN: { center: [-86.13, 40.27], scale: 5000 },
  IA: { center: [-93.21, 42.01], scale: 4500 }, KS: { center: [-98.38, 38.53], scale: 4000 },
  KY: { center: [-84.86, 37.67], scale: 4500 }, LA: { center: [-91.96, 31.07], scale: 5000 },
  ME: { center: [-69.24, 44.69], scale: 5000 }, MD: { center: [-76.80, 38.97], scale: 7000 },
  MA: { center: [-71.53, 42.41], scale: 8000 }, MI: { center: [-84.54, 44.18], scale: 3500 },
  MN: { center: [-93.90, 46.39], scale: 3500 }, MS: { center: [-89.68, 32.75], scale: 5500 },
  MO: { center: [-92.56, 38.46], scale: 4500 }, MT: { center: [-110.45, 46.88], scale: 2500 },
  NE: { center: [-99.90, 41.49], scale: 4000 }, NV: { center: [-116.42, 38.80], scale: 3000 },
  NH: { center: [-71.57, 43.68], scale: 7000 }, NJ: { center: [-74.40, 40.06], scale: 8000 },
  NM: { center: [-106.24, 34.52], scale: 3500 }, NY: { center: [-75.54, 43.00], scale: 4500 },
  NC: { center: [-79.38, 35.63], scale: 5000 }, ND: { center: [-100.47, 47.53], scale: 4000 },
  OH: { center: [-82.91, 40.37], scale: 5500 }, OK: { center: [-97.53, 35.57], scale: 4500 },
  OR: { center: [-120.55, 44.57], scale: 3500 }, PA: { center: [-77.19, 41.20], scale: 5500 },
  RI: { center: [-71.51, 41.68], scale: 15000 }, SC: { center: [-80.94, 33.86], scale: 5500 },
  SD: { center: [-100.22, 44.44], scale: 4000 }, TN: { center: [-86.35, 35.86], scale: 5000 },
  TX: { center: [-99.34, 31.05], scale: 2000 }, UT: { center: [-111.09, 39.32], scale: 3500 },
  VT: { center: [-72.71, 44.05], scale: 7000 }, VA: { center: [-78.66, 37.43], scale: 5000 },
  WA: { center: [-120.74, 47.50], scale: 4000 }, WV: { center: [-80.95, 38.49], scale: 6000 },
  WI: { center: [-89.62, 44.50], scale: 4500 }, WY: { center: [-107.55, 43.00], scale: 3500 },
};

const CITY_COORDS: Record<string, [number, number]> = {
  "Jackson-MS": [-90.1848, 32.2988], "Madison-MS": [-90.1151, 32.4609],
  "Canton-MS": [-90.0379, 32.6126], "Brandon-MS": [-89.9845, 32.2729],
  "Ridgeland-MS": [-90.1373, 32.4279], "Greenville-MS": [-91.0623, 33.4099],
  "Tylertown-MS": [-90.1401, 31.1104], "Bay Springs-MS": [-89.2895, 31.9779],
  "Byram-MS": [-90.2579, 32.2143], "Terry-MS": [-90.2940, 32.0887],
  "Clinton-MS": [-90.3218, 32.3412], "Florence-MS": [-89.9929, 32.1537],
  "Raymond-MS": [-90.4290, 32.2582], "Vicksburg-MS": [-90.8779, 32.3526],
  "Hattiesburg-MS": [-89.2903, 31.3271], "Laurel-MS": [-89.1306, 31.6941],
  "Gulfport-MS": [-89.0928, 30.3674], "Biloxi-MS": [-88.8853, 30.3960],
  "Meridian-MS": [-88.7037, 32.3643], "Natchez-MS": [-91.4032, 31.5604],
  "Corinth-MS": [-88.5223, 34.9343], "Tupelo-MS": [-88.7029, 34.2576],
  "Columbus-MS": [-88.4273, 33.4957], "Starkville-MS": [-88.8184, 33.4504],
  "Greenwood-MS": [-90.1793, 33.5162], "Pearl-MS": [-89.9926, 32.2743],
  "Richland-MS": [-90.1618, 32.2265], "Flowood-MS": [-90.1382, 32.3304],
  "Petal-MS": [-89.2581, 31.3463], "Ocean Springs-MS": [-88.8275, 30.4115],
  "Gautier-MS": [-88.6606, 30.3793], "Pascagoula-MS": [-88.5562, 30.3657],
  "Long Beach-MS": [-89.1534, 30.3510], "Horn Lake-MS": [-90.0348, 34.9548],
  "Hernando-MS": [-89.9929, 34.8240], "Southaven-MS": [-89.9787, 34.9890],
  "Olive Branch-MS": [-89.8281, 34.9618], "Grenada-MS": [-89.8087, 33.7698],
  "Clarksdale-MS": [-90.5718, 34.2001], "Cleveland-MS": [-90.7246, 33.7454],
  "Mccomb-MS": [-90.4540, 31.2438], "Columbia-MS": [-89.8350, 31.2524],
  "Brookhaven-MS": [-90.4415, 31.5793], "Poplarville-MS": [-89.5318, 30.8404],
  "Wiggins-MS": [-89.1370, 30.8582], "Ellisville-MS": [-89.1987, 31.5971],
  "Picayune-MS": [-89.6818, 30.5257], "Louin-MS": [-89.3079, 32.0487],
  "Raleigh-MS": [-89.5237, 32.0318], "Waynesboro-MS": [-88.6464, 31.6749],
  "Louisville-MS": [-89.0554, 33.1240], "Philadelphia-MS": [-89.1168, 32.7693],
  "Kosciusko-MS": [-89.5884, 33.0579], "Yazoo City-MS": [-90.4076, 32.8551],
  "D'iberville-MS": [-88.8984, 30.4363], "Little Rock-AR": [-92.2896, 34.7465],
  "Fort Smith-AR": [-94.3988, 35.3859], "Dallas-TX": [-96.7970, 32.7767],
  "Houston-TX": [-95.3698, 29.7604], "Miami-FL": [-80.1918, 25.7617],
  "Phoenix-AZ": [-112.0740, 33.4484], "Tucson-AZ": [-110.9265, 32.2226],
};

const CITY_COUNTY_FIPS: Record<string, string> = {
  "Jackson-MS": "28049", "Madison-MS": "28089", "Canton-MS": "28089",
  "Brandon-MS": "28121", "Ridgeland-MS": "28089", "Greenville-MS": "28151",
  "Tylertown-MS": "28147", "Bay Springs-MS": "28061", "Byram-MS": "28049",
  "Terry-MS": "28049", "Clinton-MS": "28049", "Florence-MS": "28121",
  "Raymond-MS": "28049", "Vicksburg-MS": "28149", "Hattiesburg-MS": "28035",
  "Laurel-MS": "28067", "Gulfport-MS": "28047", "Biloxi-MS": "28047",
  "Meridian-MS": "28075", "Natchez-MS": "28001", "Corinth-MS": "28003",
  "Tupelo-MS": "28081", "Columbus-MS": "28087", "Starkville-MS": "28105",
  "Greenwood-MS": "28083", "Pearl-MS": "28121", "Richland-MS": "28121",
  "Flowood-MS": "28121", "Petal-MS": "28035", "Ocean Springs-MS": "28059",
  "Gautier-MS": "28059", "Pascagoula-MS": "28059", "Long Beach-MS": "28047",
  "Horn Lake-MS": "28033", "Hernando-MS": "28033", "Southaven-MS": "28033",
  "Olive Branch-MS": "28033", "Grenada-MS": "28043", "Clarksdale-MS": "28027",
  "Cleveland-MS": "28011", "Mccomb-MS": "28113", "Columbia-MS": "28091",
  "Brookhaven-MS": "28085", "Poplarville-MS": "28109", "Wiggins-MS": "28131",
  "Ellisville-MS": "28067", "Picayune-MS": "28109", "Louin-MS": "28061",
  "Raleigh-MS": "28127", "Waynesboro-MS": "28153", "Louisville-MS": "28119",
  "Philadelphia-MS": "28103", "Kosciusko-MS": "28007", "Yazoo City-MS": "28163",
  "D'iberville-MS": "28047",
};

function GeographyReport({ selectedPractice }: { selectedPractice: string }) {
  const [hoveredState, setHoveredState] = useState<{ state: string; name: string; count: number; highRisk: number; mediumRisk: number; lowRisk: number } | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [selectedState, setSelectedState] = useState<string | null>(null);
  const [selectedCounty, setSelectedCounty] = useState<{ fips: string; name: string } | null>(null);
  const [hoveredCity, setHoveredCity] = useState<{ city: string; count: number; highRisk: number; mediumRisk: number; x: number; y: number } | null>(null);

  const practiceParam = selectedPractice !== "all" ? `?practiceId=${selectedPractice}` : "";

  const { data: geoData, isLoading } = useQuery<{
    byState: { state: string; count: number; highRisk: number; mediumRisk: number; lowRisk: number }[];
    topCities: { city: string; state: string; count: number; highRisk: number; mediumRisk: number }[];
    totalMapped: number;
    totalPatients: number;
  }>({
    queryKey: ["/api/admin/analytics/geographic", selectedPractice],
    queryFn: async () => {
      const res = await adminFetch(`/api/admin/analytics/geographic${practiceParam}`);
      return res.json();
    },
  });

  const { data: stateCitiesData, isLoading: stateCitiesLoading } = useQuery<{
    state: string;
    cities: { city: string; state: string; count: number; highRisk: number; mediumRisk: number }[];
  }>({
    queryKey: ["/api/admin/analytics/geographic/cities", selectedPractice, selectedState],
    queryFn: async () => {
      const params = new URLSearchParams({ state: selectedState! });
      if (selectedPractice !== "all") params.set("practiceId", selectedPractice);
      const res = await adminFetch(`/api/admin/analytics/geographic/cities?${params}`);
      return res.json();
    },
    enabled: !!selectedState,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <span className="ml-3 text-slate-500">Loading geographic data...</span>
      </div>
    );
  }

  const stateMap = Object.fromEntries((geoData?.byState ?? []).map(s => [s.state, s]));
  const maxCount = Math.max(...(geoData?.byState ?? []).map(s => s.count), 1);

  const colorScale = (count: number): string => {
    const t = Math.min(count / maxCount, 1);
    const r = Math.round(219 + (29 - 219) * t);
    const g = Math.round(190 + (78 - 190) * t);
    const b = Math.round(254 + (216 - 254) * t);
    return `rgb(${r},${g},${b})`;
  };

  const statesServed = geoData?.byState?.length ?? 0;
  const primaryState = geoData?.byState?.[0];
  const primaryPct = geoData && geoData.totalMapped > 0
    ? Math.round((primaryState?.count ?? 0) / geoData.totalMapped * 100)
    : 0;
  const citiesCount = new Set((geoData?.topCities ?? []).map(c => c.city)).size;

  const stateCities = selectedState ? (stateCitiesData?.cities ?? []) : [];
  const displayedCities = selectedCounty
    ? stateCities.filter(c => CITY_COUNTY_FIPS[`${c.city}-${c.state}`] === selectedCounty.fips)
    : selectedState
      ? stateCities
      : (geoData?.topCities ?? []);
  const displayMax = Math.max(...displayedCities.map(c => c.count), 1);

  const handleStateClick = (stateCode: string | undefined, hasData: boolean) => {
    if (!stateCode || !hasData) return;
    setSelectedCounty(null);
    setSelectedState(prev => prev === stateCode ? null : stateCode);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Total Patients", value: (geoData?.totalPatients ?? 0).toLocaleString(), sub: `${geoData?.totalMapped ?? 0} with location data`, icon: Users, color: "text-blue-600 bg-blue-50" },
          { label: "States Served", value: statesServed, sub: "Active patient states", icon: MapIcon, color: "text-violet-600 bg-violet-50" },
          { label: "Primary Market", value: primaryState ? `${primaryState.state} — ${primaryPct}%` : "—", sub: STATE_NAMES[primaryState?.state ?? ""] ?? "", icon: MapPin, color: "text-emerald-600 bg-emerald-50" },
          { label: "Cities Covered", value: citiesCount, sub: "Top 25 cities overall", icon: Globe, color: "text-amber-600 bg-amber-50" },
        ].map(kpi => (
          <Card key={kpi.label} className="ambient-shadow ghost-border">
            <CardContent className="p-4 flex items-start gap-3">
              <div className={`p-2 rounded-lg ${kpi.color.split(" ")[1]}`}>
                <kpi.icon className={`w-5 h-5 ${kpi.color.split(" ")[0]}`} />
              </div>
              <div>
                <p className="text-xs text-on-surface-variant uppercase tracking-widest font-bold">{kpi.label}</p>
                <p className="text-4xl font-extrabold font-headline text-slate-800 mt-0.5">{kpi.value}</p>
                <p className="text-xs text-slate-400 mt-0.5">{kpi.sub}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Map + State list side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Map card — switches between US choropleth and state drill-down */}
        <Card className="lg:col-span-3">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                {selectedState ? (
                  <button
                    onClick={() => { setSelectedState(null); setSelectedCounty(null); }}
                    className="flex items-center gap-1.5 text-blue-500 hover:text-blue-700 transition-colors"
                    title="Back to US view"
                  >
                    <MapIcon className="w-4 h-4" />
                    <span className="text-xs font-medium">← All States</span>
                  </button>
                ) : (
                  <>
                    <MapIcon className="w-4 h-4 text-blue-500" />
                    <span>Patient Distribution by State</span>
                  </>
                )}
                {selectedState && (
                  <span className="text-slate-700 font-semibold ml-1">
                    {STATE_NAMES[selectedState] ?? selectedState} — Counties &amp; Cities
                  </span>
                )}
              </CardTitle>
              <span className="text-xs text-slate-400 italic">
                {selectedState ? "Scroll to zoom · drag to pan · hover cities" : "Click a state to zoom in"}
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-2 relative">
            {!selectedState ? (
              /* ── US Choropleth View ── */
              <>
                <div className="relative w-full" style={{ height: 320 }}>
                  <ComposableMap projection="geoAlbersUsa" style={{ width: "100%", height: "100%" }}>
                    <ZoomableGroup zoom={1} center={[-96, 38]}>
                      <Geographies geography={US_GEO_URL}>
                        {({ geographies }: { geographies: any[] }) =>
                          geographies.map((geo: any) => {
                            const fips = String(geo.id).padStart(2, "0");
                            const stateCode = FIPS_TO_STATE[fips];
                            const stateData = stateCode ? stateMap[stateCode] : undefined;
                            const count = stateData?.count ?? 0;
                            const baseFill = count > 0 ? colorScale(count) : "#f1f5f9";
                            return (
                              <Geography
                                key={geo.rsmKey}
                                geography={geo}
                                fill={baseFill}
                                stroke="#ffffff"
                                strokeWidth={0.5}
                                style={{
                                  default: { outline: "none" },
                                  hover: { outline: "none", fill: count > 0 ? colorScale(Math.min(count * 1.2, maxCount)) : "#e2e8f0", cursor: count > 0 ? "pointer" : "default" },
                                  pressed: { outline: "none" },
                                }}
                                onClick={() => handleStateClick(stateCode, count > 0)}
                                onMouseEnter={(evt: React.MouseEvent) => {
                                  if (stateCode) {
                                    setHoveredState({ state: stateCode, name: STATE_NAMES[stateCode] ?? stateCode, count, highRisk: stateData?.highRisk ?? 0, mediumRisk: stateData?.mediumRisk ?? 0, lowRisk: stateData?.lowRisk ?? 0 });
                                    const rect = (evt.currentTarget as HTMLElement).closest("div")?.getBoundingClientRect();
                                    setTooltipPos({ x: evt.clientX - (rect?.left ?? 0), y: evt.clientY - (rect?.top ?? 0) });
                                  }
                                }}
                                onMouseLeave={() => setHoveredState(null)}
                              />
                            );
                          })
                        }
                      </Geographies>
                    </ZoomableGroup>
                  </ComposableMap>
                  {hoveredState && hoveredState.count > 0 && (
                    <div className="absolute pointer-events-none z-20 bg-slate-800 text-white text-xs rounded-lg p-3 shadow-xl min-w-[160px]"
                      style={{ left: tooltipPos.x + 12, top: Math.max(8, tooltipPos.y - 80) }}>
                      <div className="font-semibold text-sm mb-1">{hoveredState.name}</div>
                      <div className="text-slate-200">{hoveredState.count.toLocaleString()} patients</div>
                      <div className="mt-1.5 space-y-0.5">
                        <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-400 inline-block" /><span className="text-slate-300">High: {hoveredState.highRisk}</span></div>
                        <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /><span className="text-slate-300">Medium: {hoveredState.mediumRisk}</span></div>
                        <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /><span className="text-slate-300">Low: {hoveredState.lowRisk}</span></div>
                      </div>
                      <div className="mt-2 pt-1.5 border-t border-slate-600 text-slate-400 text-xs">Click to zoom in ↓</div>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 px-2 pb-1 justify-end">
                  <span className="text-xs text-slate-400">Fewer</span>
                  <div className="flex h-3 w-28 rounded overflow-hidden">
                    {[0.05, 0.2, 0.4, 0.6, 0.8, 1].map(t => (
                      <div key={t} className="flex-1" style={{ background: colorScale(t * maxCount) }} />
                    ))}
                  </div>
                  <span className="text-xs text-slate-400">More</span>
                </div>
              </>
            ) : (
              /* ── State Drill-Down View: county choropleth + city bubbles ── */
              (() => {
                const stateFips = STATE_FIPS[selectedState] ?? "";
                const mapCfg = STATE_MAP_CONFIG[selectedState] ?? { center: [-96, 38] as [number, number], scale: 1000 };
                const cities = stateCitiesData?.cities ?? [];
                const countyPatients: Record<string, { count: number; highRisk: number; mediumRisk: number }> = {};
                cities.forEach(c => {
                  const fips = CITY_COUNTY_FIPS[`${c.city}-${c.state}`];
                  if (fips) {
                    if (!countyPatients[fips]) countyPatients[fips] = { count: 0, highRisk: 0, mediumRisk: 0 };
                    countyPatients[fips].count += c.count;
                    countyPatients[fips].highRisk += c.highRisk;
                    countyPatients[fips].mediumRisk += c.mediumRisk;
                  }
                });
                const maxCounty = Math.max(...Object.values(countyPatients).map(v => v.count), 1);
                const countyColorScale = (cnt: number): string => {
                  const t = Math.min(cnt / maxCounty, 1);
                  const r = Math.round(219 + (29 - 219) * t);
                  const g = Math.round(190 + (78 - 190) * t);
                  const b = Math.round(254 + (216 - 254) * t);
                  return `rgb(${r},${g},${b})`;
                };
                const maxCity = Math.max(...cities.map(c => c.count), 1);
                return (
                  <>
                    {stateCitiesLoading ? (
                      <div className="flex items-center justify-center" style={{ height: 320 }}>
                        <Loader2 className="w-6 h-6 animate-spin text-blue-400 mr-2" />
                        <span className="text-sm text-slate-400">Loading county data...</span>
                      </div>
                    ) : (
                      <div className="relative w-full" style={{ height: 340 }}>
                        <ComposableMap
                          projection="geoMercator"
                          projectionConfig={{ center: mapCfg.center, scale: mapCfg.scale }}
                          style={{ width: "100%", height: "100%" }}
                        >
                          <ZoomableGroup center={mapCfg.center} zoom={1} minZoom={1} maxZoom={12}>
                            {/* County choropleth */}
                            <Geographies geography={COUNTIES_GEO_URL}>
                              {({ geographies }: { geographies: any[] }) =>
                                geographies
                                  .filter((geo: any) => String(geo.id).padStart(5, "0").startsWith(stateFips))
                                  .map((geo: any) => {
                                    const cFips = String(geo.id).padStart(5, "0");
                                    const cData = countyPatients[cFips];
                                    const cCount = cData?.count ?? 0;
                                    const isCountySelected = selectedCounty?.fips === cFips;
                                    const countyDimmed = selectedCounty && !isCountySelected;
                                    const baseFill = cCount > 0 ? countyColorScale(cCount) : "#e8f0fe";
                                    const fill = countyDimmed ? "#e8edf5" : baseFill;
                                    return (
                                      <Geography
                                        key={geo.rsmKey}
                                        geography={geo}
                                        fill={fill}
                                        stroke={isCountySelected ? "#f59e0b" : "#93c5fd"}
                                        strokeWidth={isCountySelected ? 2 : 0.5}
                                        style={{
                                          default: { outline: "none" },
                                          hover: { outline: "none", fill: countyDimmed ? "#dde5f0" : (cCount > 0 ? countyColorScale(Math.min(cCount * 1.2, maxCounty)) : "#dbeafe"), cursor: "pointer" },
                                          pressed: { outline: "none" },
                                        }}
                                        onClick={() => {
                                          const countyName = (geo.properties?.name ?? cFips) + " County";
                                          setSelectedCounty(prev => prev?.fips === cFips ? null : { fips: cFips, name: countyName });
                                        }}
                                      />
                                    );
                                  })
                              }
                            </Geographies>
                            {/* City bubble markers — hidden outside selected county */}
                            {cities
                              .filter(city => !selectedCounty || CITY_COUNTY_FIPS[`${city.city}-${city.state}`] === selectedCounty.fips)
                              .map(city => {
                              const coordKey = `${city.city}-${city.state}`;
                              const coords = CITY_COORDS[coordKey];
                              if (!coords) return null;
                              const r = 4 + (city.count / maxCity) * 20;
                              const riskRatio = city.count > 0 ? city.highRisk / city.count : 0;
                              const fill = riskRatio > 0.3 ? "rgba(239,68,68,0.80)" : riskRatio > 0.15 ? "rgba(245,158,11,0.80)" : "rgba(59,130,246,0.80)";
                              return (
                                <Marker key={coordKey} coordinates={coords}>
                                  <circle
                                    r={r}
                                    fill={fill}
                                    stroke="#ffffff"
                                    strokeWidth={1.5}
                                    style={{ cursor: "pointer" }}
                                    onMouseEnter={(evt: React.MouseEvent<SVGCircleElement>) => {
                                      const rect = (evt.currentTarget as SVGCircleElement).closest("div")?.getBoundingClientRect();
                                      setHoveredCity({ city: city.city, count: city.count, highRisk: city.highRisk, mediumRisk: city.mediumRisk, x: evt.clientX - (rect?.left ?? 0), y: evt.clientY - (rect?.top ?? 0) });
                                    }}
                                    onMouseLeave={() => setHoveredCity(null)}
                                  />
                                </Marker>
                              );
                            })}
                          </ZoomableGroup>
                        </ComposableMap>
                        {/* City hover tooltip */}
                        {hoveredCity && (
                          <div className="absolute pointer-events-none z-20 bg-slate-800 text-white text-xs rounded-lg p-3 shadow-xl min-w-[150px]"
                            style={{ left: hoveredCity.x + 12, top: Math.max(8, hoveredCity.y - 90) }}>
                            <div className="font-semibold text-sm mb-1">{hoveredCity.city}</div>
                            <div className="text-slate-200">{hoveredCity.count.toLocaleString()} patients</div>
                            <div className="mt-1.5 space-y-0.5">
                              <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-400 inline-block" /><span className="text-slate-300">High: {hoveredCity.highRisk}</span></div>
                              <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /><span className="text-slate-300">Med: {hoveredCity.mediumRisk}</span></div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {/* Legend */}
                    <div className="flex items-center justify-between px-2 pb-1">
                      <div className="flex items-center gap-3 text-xs text-slate-400">
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-blue-500 inline-block opacity-80" /> Low risk</span>
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-amber-400 inline-block opacity-80" /> Med risk</span>
                        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block opacity-80" /> High risk</span>
                        <span className="text-slate-300">• Circle size = patient volume</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400">County: Fewer</span>
                        <div className="flex h-3 w-20 rounded overflow-hidden">
                          {[0.1, 0.3, 0.6, 0.8, 1].map(t => (
                            <div key={t} className="flex-1" style={{ background: countyColorScale(t * maxCounty) }} />
                          ))}
                        </div>
                        <span className="text-xs text-slate-400">More</span>
                      </div>
                    </div>
                  </>
                );
              })()
            )}
          </CardContent>
        </Card>

        {/* State Breakdown List */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-500" />
              Patients by State
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {(geoData?.byState ?? []).map(row => {
                const pct = geoData && geoData.totalMapped > 0 ? (row.count / geoData.totalMapped) * 100 : 0;
                const isSelected = selectedState === row.state;
                const dimmed = selectedState && !isSelected;
                return (
                  <div
                    key={row.state}
                    onClick={() => handleStateClick(row.state, true)}
                    className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                      isSelected ? "bg-amber-50 border-l-2 border-amber-400" : dimmed ? "opacity-40 hover:opacity-70 hover:bg-slate-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="w-8 text-center">
                      <span className={`text-xs font-bold rounded px-1.5 py-0.5 ${isSelected ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600"}`}>
                        {row.state}
                      </span>
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-xs text-slate-600">{STATE_NAMES[row.state] ?? row.state}</span>
                        <span className="text-xs font-semibold text-slate-700">{row.count.toLocaleString()}</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-1.5">
                        <div className={`h-1.5 rounded-full ${isSelected ? "bg-amber-400" : "bg-blue-500"}`} style={{ width: `${Math.min(pct, 100)}%` }} />
                      </div>
                    </div>
                    <div className="text-xs text-slate-400 w-9 text-right">{pct.toFixed(1)}%</div>
                  </div>
                );
              })}
              {(geoData?.byState ?? []).length === 0 && (
                <div className="py-8 text-center text-slate-400 text-sm">No geographic data available</div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Cities Table — filtered when a state is selected */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-500" />
              {selectedCounty
                ? `Cities in ${selectedCounty.name}`
                : selectedState
                  ? `Cities in ${STATE_NAMES[selectedState] ?? selectedState}`
                  : "Top Cities by Patient Volume"}
            </CardTitle>
            <div className="flex items-center gap-2">
              {selectedCounty && (
                <button
                  onClick={() => setSelectedCounty(null)}
                  className="flex items-center gap-1.5 text-xs bg-amber-100 text-amber-700 hover:bg-amber-200 rounded-full px-3 py-1 font-medium transition-colors"
                >
                  <span className="font-bold">{selectedCounty.name}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {selectedState && !selectedCounty && (
                <button
                  onClick={() => setSelectedState(null)}
                  className="flex items-center gap-1.5 text-xs bg-amber-100 text-amber-700 hover:bg-amber-200 rounded-full px-3 py-1 font-medium transition-colors"
                >
                  <span className="font-bold">{selectedState}</span>
                  <X className="w-3 h-3" />
                  <span>Clear filter</span>
                </button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {selectedState && stateCitiesLoading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="w-5 h-5 animate-spin text-blue-400 mr-2" />
              <span className="text-sm text-slate-400">Loading cities for {STATE_NAMES[selectedState] ?? selectedState}...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-xs text-slate-500 uppercase tracking-wide">
                    <th className="text-left px-4 py-2.5 font-medium">#</th>
                    <th className="text-left px-4 py-2.5 font-medium">City</th>
                    {!selectedState && <th className="text-left px-4 py-2.5 font-medium">State</th>}
                    <th className="text-right px-4 py-2.5 font-medium">Patients</th>
                    <th className="text-right px-4 py-2.5 font-medium hidden md:table-cell">High Risk</th>
                    <th className="text-right px-4 py-2.5 font-medium hidden md:table-cell">Medium Risk</th>
                    <th className="px-4 py-2.5 font-medium hidden lg:table-cell">Distribution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedCities.map((city, idx) => {
                    const barW = (city.count / displayMax) * 100;
                    return (
                      <tr key={`${city.city}-${city.state}-${idx}`} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-400 text-xs w-8">{idx + 1}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-700">{city.city}</td>
                        {!selectedState && (
                          <td className="px-4 py-2.5">
                            <span className="text-xs font-semibold text-slate-500 bg-slate-100 rounded px-1.5 py-0.5">{city.state}</span>
                          </td>
                        )}
                        <td className="px-4 py-2.5 text-right font-semibold text-slate-700">{city.count.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right hidden md:table-cell">
                          <span className="text-red-600 font-medium">{city.highRisk}</span>
                        </td>
                        <td className="px-4 py-2.5 text-right hidden md:table-cell">
                          <span className="text-amber-600 font-medium">{city.mediumRisk}</span>
                        </td>
                        <td className="px-4 py-2.5 hidden lg:table-cell">
                          <div className="w-full bg-slate-100 rounded-full h-2">
                            <div className="h-2 rounded-full bg-blue-400" style={{ width: `${barW}%` }} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {displayedCities.length === 0 && (
                <div className="py-8 text-center text-slate-400 text-sm">
                  {selectedCounty
                    ? `No mapped cities found in ${selectedCounty.name}`
                    : selectedState
                      ? `No city data found for ${STATE_NAMES[selectedState] ?? selectedState}`
                      : "No city data available"}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const CPT_LINE_COLORS_ADMIN: Record<string, string> = {
  "99490": "#3b82f6",
  "99439": "#93c5fd",
  "99487": "#1e3a8a",
  "99457": "#22c55e",
  "99458": "#86efac",
  "99454": "#0d9488",
  "99484": "#8b5cf6",
};

const PROGRAM_BADGE_COLORS_ADMIN: Record<string, string> = {
  CCM: "bg-blue-100 text-blue-700",
  RPM: "bg-green-100 text-green-700",
  BHI: "bg-purple-100 text-purple-700",
  TCM: "bg-amber-100 text-amber-700",
  APCM: "bg-cyan-100 text-cyan-700",
  PCM: "bg-pink-100 text-pink-700",
};

function fmtCptMonthLabel(ym: string) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  const d = new Date(parseInt(y), parseInt(m) - 1, 1);
  return d.toLocaleDateString("en-US", { month: "short" }) + " '" + y.slice(2);
}

function fmtCptDollars(cents: number) {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function CptTrendsReport({ selectedPractice }: { selectedPractice: string }) {
  const [cptMonths, setCptMonths] = useState(12);
  const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";

  const { data: cptData, isLoading } = useQuery<{
    months: string[];
    series: Array<{ cptCode: string; description: string; program: string; rate: number; data: Array<{ month: string; patientCount: number; revenue: number }> }>;
    totalsByCode: Record<string, { curr: { patientCount: number; revenue: number }; prev: { patientCount: number; revenue: number }; totalPatients: number; totalRevenue: number }>;
  }>({
    queryKey: ["/api/admin/analytics/cpt-trends", cptMonths, selectedPractice],
    queryFn: () => adminFetch(`/api/admin/analytics/cpt-trends?months=${cptMonths}${practiceParam}`).then(r => r.json()),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-72 bg-slate-100 rounded-lg animate-pulse" />
        <div className="h-64 bg-slate-100 rounded-lg animate-pulse" />
        <div className="h-48 bg-slate-100 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (!cptData || cptData.series.length === 0) {
    return (
      <Card>
        <CardContent className="py-16 text-center text-slate-400">
          <Code2 className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">No CPT qualification data found</p>
          <p className="text-xs mt-1">This appears when no patients have logged time via ThoroughCare in the selected period.</p>
        </CardContent>
      </Card>
    );
  }

  const totalRevThisMonth = cptData.series.reduce((s, ser) => s + (cptData.totalsByCode[ser.cptCode]?.curr.revenue ?? 0), 0);
  const topCode = cptData.series[0];
  const topCodeTotals = cptData.totalsByCode[topCode?.cptCode];
  const growingCount = cptData.series.filter(s => {
    const t = cptData.totalsByCode[s.cptCode];
    return t && t.curr.patientCount > t.prev.patientCount;
  }).length;

  const patientChartData = cptData.months.map(m => {
    const row: Record<string, number | string> = { month: fmtCptMonthLabel(m) };
    for (const s of cptData.series) {
      const d = s.data.find(d => d.month === m);
      row[s.cptCode] = d?.patientCount ?? 0;
    }
    return row;
  });

  const revenueChartData = cptData.months.map(m => {
    const row: Record<string, number | string> = { month: fmtCptMonthLabel(m) };
    for (const s of cptData.series) {
      const d = s.data.find(d => d.month === m);
      row[s.cptCode] = d ? Math.round(d.revenue / 100) : 0;
    }
    return row;
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
            <Code2 className="w-4 h-4 text-blue-600" />
            CPT Code Growth Trends
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">Monthly qualified patient counts and projected revenue per billing code</p>
        </div>
        <div className="flex gap-2">
          {[6, 12].map(n => (
            <Button key={n} size="sm" variant={cptMonths === n ? "default" : "outline"} onClick={() => setCptMonths(n)} className="text-xs h-7 px-3">
              {n}mo
            </Button>
          ))}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-xs text-slate-500 font-medium">Active Codes</p>
          <p className="text-2xl font-bold text-blue-600">{cptData.series.length}</p>
          <p className="text-xs text-slate-400">billing codes tracked</p>
        </CardContent></Card>
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-xs text-slate-500 font-medium">Highest Volume</p>
          <p className="text-2xl font-bold font-mono" style={{ color: CPT_LINE_COLORS_ADMIN[topCode?.cptCode] ?? "#22c55e" }}>{topCode?.cptCode ?? "—"}</p>
          <p className="text-xs text-slate-400">{topCodeTotals?.totalPatients.toLocaleString() ?? 0} patient-months</p>
        </CardContent></Card>
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-xs text-slate-500 font-medium">Growing Codes</p>
          <p className="text-2xl font-bold text-emerald-600">{growingCount}</p>
          <p className="text-xs text-slate-400">vs prior month</p>
        </CardContent></Card>
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-xs text-slate-500 font-medium">This Month Revenue</p>
          <p className="text-2xl font-bold text-slate-800">{fmtCptDollars(totalRevThisMonth)}</p>
          <p className="text-xs text-slate-400">projected, all codes</p>
        </CardContent></Card>
      </div>

      {/* Patient count trend — multi-line */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-500" />
            Patients Qualifying per CPT Code — Last {cptMonths} Months
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={patientChartData} margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} />
              <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} allowDecimals={false} />
              <Tooltip formatter={(v: number, name: string) => [`${v} patients`, name]} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              {cptData.series.map(s => (
                <Line key={s.cptCode} type="monotone" dataKey={s.cptCode} stroke={CPT_LINE_COLORS_ADMIN[s.cptCode] ?? "#94a3b8"} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Revenue trend — stacked bar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-green-500" />
            Projected Revenue per CPT Code — Last {cptMonths} Months
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={revenueChartData} margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} />
              <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}K` : v}`} />
              <Tooltip formatter={(v: number, name: string) => [`$${v.toLocaleString()}`, name]} />
              <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
              {cptData.series.map(s => (
                <Bar key={s.cptCode} dataKey={s.cptCode} stackId="rev" fill={CPT_LINE_COLORS_ADMIN[s.cptCode] ?? "#94a3b8"} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Summary table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-slate-400" />
            Code Summary
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 bg-slate-50">
                <tr>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">CPT Code</th>
                  <th className="text-left px-4 py-2.5 text-xs font-semibold text-slate-500">Description</th>
                  <th className="text-center px-4 py-2.5 text-xs font-semibold text-slate-500">Program</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Rate</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Prior Mo.</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">This Mo.</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Change</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">This Mo. Rev.</th>
                  <th className="text-right px-4 py-2.5 text-xs font-semibold text-slate-500">Period Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {cptData.series.map(s => {
                  const t = cptData.totalsByCode[s.cptCode];
                  const change = t ? t.curr.patientCount - t.prev.patientCount : 0;
                  const lineColor = CPT_LINE_COLORS_ADMIN[s.cptCode] ?? "#94a3b8";
                  return (
                    <tr key={s.cptCode} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono font-bold text-sm" style={{ color: lineColor }}>{s.cptCode}</td>
                      <td className="px-4 py-2.5 text-slate-600 text-xs">{s.description}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${PROGRAM_BADGE_COLORS_ADMIN[s.program] ?? "bg-slate-100 text-slate-600"}`}>{s.program}</span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-500 text-xs">{fmtCptDollars(s.rate)}</td>
                      <td className="px-4 py-2.5 text-right text-slate-600">{t?.prev.patientCount ?? 0}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-800">{t?.curr.patientCount ?? 0}</td>
                      <td className="px-4 py-2.5 text-right">
                        {change === 0
                          ? <span className="text-xs text-slate-400 flex items-center justify-end gap-0.5"><Minus className="w-3 h-3" />—</span>
                          : change > 0
                            ? <span className="text-xs text-green-600 font-medium flex items-center justify-end gap-0.5"><ArrowUpRight className="w-3 h-3" />+{change}</span>
                            : <span className="text-xs text-red-500 font-medium flex items-center justify-end gap-0.5"><ArrowDownRight className="w-3 h-3" />{change}</span>
                        }
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-green-700">{fmtCptDollars(t?.curr.revenue ?? 0)}</td>
                      <td className="px-4 py-2.5 text-right text-slate-600">{fmtCptDollars(t?.totalRevenue ?? 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50">
                <tr>
                  <td colSpan={7} className="px-4 py-2.5 text-xs font-semibold text-slate-500">Totals</td>
                  <td className="px-4 py-2.5 text-right font-bold text-green-700">{fmtCptDollars(cptData.series.reduce((s, ser) => s + (cptData.totalsByCode[ser.cptCode]?.curr.revenue ?? 0), 0))}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-slate-700">{fmtCptDollars(cptData.series.reduce((s, ser) => s + (cptData.totalsByCode[ser.cptCode]?.totalRevenue ?? 0), 0))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
        <TrendingUp className="w-4 h-4 mt-0.5 shrink-0" />
        <p>
          <strong>Note:</strong> Figures are <em>projected</em> — patients qualify for codes based on TC time logged and program enrollment thresholds. Actual billed amounts depend on claim submission and payer adjudication.
        </p>
      </div>
    </div>
  );
}

function AnalyticsTab({ selectedMonth, currentYear, selectedPractice, selectedDepartment = "all" }: { selectedMonth: string; currentYear: number; selectedPractice: string; selectedDepartment?: string | "all" }) {
  const [reportTab, setReportTab] = useState<"revenue" | "staff" | "patients" | "programs" | "practices" | "time" | "geography" | "cpt">("revenue");

  const reportTabs = [
    { id: "revenue" as const, label: "Revenue", icon: DollarSign },
    { id: "staff" as const, label: "Staff & Managers", icon: Users },
    { id: "patients" as const, label: "Patients", icon: Heart },
    { id: "programs" as const, label: "Programs", icon: Activity },
    { id: "practices" as const, label: "Practices", icon: Building2 },
    { id: "time" as const, label: "Time Analysis", icon: Clock },
    { id: "geography" as const, label: "Geography", icon: MapIcon },
    { id: "cpt" as const, label: "CPT Trends", icon: Code2 },
  ];

  return (
    <div className="space-y-4">
      <div className="flex bg-slate-100 rounded-lg p-1 gap-1 flex-wrap">
        {reportTabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setReportTab(tab.id)}
              className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                reportTab === tab.id ? "bg-blue-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {reportTab === "revenue" && <RevenueReport selectedMonth={selectedMonth} currentYear={currentYear} selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
      {reportTab === "staff" && <StaffAndManagersTab selectedMonth={selectedMonth} currentYear={currentYear} selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
      {reportTab === "patients" && <PatientEngagementReport selectedMonth={selectedMonth} currentYear={currentYear} selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
      {reportTab === "programs" && <ProgramPerformanceReport selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
      {reportTab === "practices" && <PracticeDeepDiveReport selectedMonth={selectedMonth} currentYear={currentYear} />}
      {reportTab === "time" && <TimeDistributionReport selectedMonth={selectedMonth} currentYear={currentYear} selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
      {reportTab === "geography" && <GeographyReport selectedPractice={selectedPractice} />}
      {reportTab === "cpt" && <CptTrendsReport selectedPractice={selectedPractice} />}
    </div>
  );
}

function RevenueReport({ selectedMonth, currentYear, selectedPractice, selectedDepartment }: { selectedMonth: string; currentYear: number; selectedPractice: string; selectedDepartment: string }) {
  const [trendMonths, setTrendMonths] = useState(6);
  const [revenueTrends, setRevenueTrends] = useState<any[]>([]);
  const [enrollmentTrends, setEnrollmentTrends] = useState<any[]>([]);
  const [revenueByProgram, setRevenueByProgram] = useState<any[]>([]);
  const [practiceComparison, setPracticeComparison] = useState<any[]>([]);
  const [trendsLoading, setTrendsLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setTrendsLoading(true);
      try {
        const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";
        const deptParam = selectedDepartment !== "all" ? `&department=${encodeURIComponent(selectedDepartment)}` : "";
        const [revRes, enrRes, progRes, compRes] = await Promise.all([
          adminFetch(`/api/admin/trends/revenue?months=${trendMonths}${practiceParam}${deptParam}`),
          adminFetch(`/api/admin/trends/enrollments?months=${trendMonths}${practiceParam}${deptParam}`),
          adminFetch(`/api/admin/trends/revenue-by-program?months=${trendMonths}${practiceParam}${deptParam}`),
          adminFetch(`/api/admin/trends/practice-comparison?month=${selectedMonth}&year=${currentYear}`),
        ]);
        if (revRes.ok) setRevenueTrends(await revRes.json());
        if (enrRes.ok) setEnrollmentTrends(await enrRes.json());
        if (progRes.ok) setRevenueByProgram(await progRes.json());
        if (compRes.ok) setPracticeComparison(await compRes.json());
      } catch {}
      setTrendsLoading(false);
    };
    load();
  }, [trendMonths, selectedPractice, selectedDepartment, selectedMonth, currentYear]);

  const handleExport = async (type: string) => {
    try {
      const res = await adminFetch(`/api/admin/export/${type}?month=${selectedMonth}&year=${currentYear}`);
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${type}_${selectedMonth}_${currentYear}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {}
  };

  const formatRevenue = (cents: number) => `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  const rawChartData = revenueTrends.map((r, i) => ({
    label: `${r.month} '${String(r.year).slice(2)}`,
    revenue: Math.round(r.totalRevenue / 100),
    claims: r.totalClaims,
    enrolled: enrollmentTrends[i]?.enrolled || 0,
    inactive: enrollmentTrends[i]?.inactive || 0,
  }));
  // Trim trailing months with no revenue data (sync hasn't run yet)
  const lastWithRevenue = rawChartData.reduce((last, r, i) => r.revenue > 0 ? i : last, -1);
  const chartData = lastWithRevenue >= 0 ? rawChartData.slice(0, lastWithRevenue + 1) : rawChartData;

  const rawProgramChartData = revenueByProgram.map((r) => ({
    label: `${r.month} '${String(r.year).slice(2)}`,
    CCM: Math.round((r.CCM || 0) / 100),
    RPM: Math.round((r.RPM || 0) / 100),
    BHI: Math.round((r.BHI || 0) / 100),
    PCM: Math.round((r.PCM || 0) / 100),
    RTM: Math.round((r.RTM || 0) / 100),
    APCM: Math.round((r.APCM || 0) / 100),
  }));
  const lastProgWithRevenue = rawProgramChartData.reduce((last, r, i) =>
    (r.CCM + r.RPM + r.BHI + r.PCM + r.RTM + r.APCM) > 0 ? i : last, -1);
  const programChartData = lastProgWithRevenue >= 0 ? rawProgramChartData.slice(0, lastProgWithRevenue + 1) : rawProgramChartData;

  const totalRevenue = revenueTrends.reduce((s, r) => s + r.totalRevenue, 0);
  const totalClaims = revenueTrends.reduce((s, r) => s + r.totalClaims, 0);
  const totalEnrolled = enrollmentTrends.length > 0 ? enrollmentTrends[enrollmentTrends.length - 1]?.enrolled || 0 : 0;
  const totalInactive = enrollmentTrends.length > 0 ? enrollmentTrends[enrollmentTrends.length - 1]?.inactive || 0 : 0;
  const avgRevenuePerMonth = revenueTrends.length > 0 ? totalRevenue / revenueTrends.length : 0;
  const latestRevenue = revenueTrends.length > 0 ? revenueTrends[revenueTrends.length - 1]?.totalRevenue || 0 : 0;
  const previousRevenue = revenueTrends.length > 1 ? revenueTrends[revenueTrends.length - 2]?.totalRevenue || 0 : 0;
  const revenueChange = previousRevenue > 0 ? ((latestRevenue - previousRevenue) / previousRevenue * 100).toFixed(1) : "0";

  const PROGRAM_COLORS: Record<string, string> = { CCM: "#2563eb", RPM: "#7c3aed", BHI: "#059669", PCM: "#d97706", RTM: "#dc2626", APCM: "#0891b2" };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex gap-2">
          {[1, 3, 6, 12].map((m) => (
            <Button key={m} variant={trendMonths === m ? "default" : "outline"} size="sm" onClick={() => setTrendMonths(m)}>{m} Month{m > 1 ? "s" : ""}</Button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => handleExport("revenue")}><Download className="w-4 h-4 mr-1" /> Revenue CSV</Button>
          <Button variant="outline" size="sm" onClick={() => handleExport("enrollments")}><Download className="w-4 h-4 mr-1" /> Enrollment CSV</Button>
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><DollarSign className="w-4 h-4 text-green-600" /><p className="text-sm text-slate-500">Total Revenue ({trendMonths}mo)</p></div><p className="text-2xl font-bold text-green-600">{formatRevenue(totalRevenue)}</p><p className="text-xs text-slate-400 mt-1">Avg {formatRevenue(avgRevenuePerMonth)}/mo</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><TrendingUp className="w-4 h-4 text-blue-600" /><p className="text-sm text-slate-500">Month-over-Month</p></div><p className={`text-2xl font-bold ${Number(revenueChange) >= 0 ? "text-green-600" : "text-red-600"}`}>{Number(revenueChange) >= 0 ? "+" : ""}{revenueChange}%</p><p className="text-xs text-slate-400 mt-1">Latest: {formatRevenue(latestRevenue)}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Receipt className="w-4 h-4 text-blue-600" /><p className="text-sm text-slate-500">Total Claims ({trendMonths}mo)</p></div><p className="text-2xl font-bold text-blue-600">{totalClaims.toLocaleString()}</p><p className="text-xs text-slate-400 mt-1">Avg {Math.round(totalClaims / (trendMonths || 1)).toLocaleString()}/mo</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Activity className="w-4 h-4 text-purple-600" /><p className="text-sm text-slate-500">Current Enrolled</p></div><p className="text-2xl font-bold text-purple-600">{totalEnrolled.toLocaleString()}</p><p className="text-xs text-slate-400 mt-1">{totalInactive.toLocaleString()} inactive</p></CardContent></Card>
      </div>
      {trendsLoading ? (<div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading analytics...</div>) : (
        <>
          <Card><CardHeader><CardTitle className="text-base">Revenue Trend</CardTitle></CardHeader><CardContent>{chartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No revenue data available.</p> : (<ResponsiveContainer width="100%" height={300}><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" fontSize={12} /><YAxis fontSize={12} tickFormatter={(v) => `$${v >= 1000 ? `${(v/1000).toFixed(0)}K` : v}`} /><Tooltip formatter={(v: number) => [`$${v.toLocaleString()}`, "Revenue"]} /><Bar dataKey="revenue" fill="#2563eb" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>)}</CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">Revenue by Program</CardTitle></CardHeader><CardContent>{programChartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No program data available.</p> : (<ResponsiveContainer width="100%" height={350}><BarChart data={programChartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" fontSize={12} /><YAxis fontSize={12} tickFormatter={(v) => `$${v >= 1000 ? `${(v/1000).toFixed(0)}K` : v}`} /><Tooltip formatter={(v: number) => [`$${v.toLocaleString()}`, ""]} /><Legend />{Object.entries(PROGRAM_COLORS).map(([key, color]) => <Bar key={key} dataKey={key} stackId="a" fill={color} name={key} />)}</BarChart></ResponsiveContainer>)}</CardContent></Card>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card><CardHeader><CardTitle className="text-base">Enrollment Trend</CardTitle></CardHeader><CardContent>{chartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No enrollment data available.</p> : (<ResponsiveContainer width="100%" height={250}><LineChart data={chartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Legend /><Line type="monotone" dataKey="enrolled" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} name="Enrolled" /><Line type="monotone" dataKey="inactive" stroke="#ef4444" strokeWidth={2} dot={{ r: 3 }} name="Inactive" /></LineChart></ResponsiveContainer>)}</CardContent></Card>
            <Card><CardHeader><CardTitle className="text-base">Claims Volume</CardTitle></CardHeader><CardContent>{chartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No claims data available.</p> : (<ResponsiveContainer width="100%" height={250}><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Bar dataKey="claims" fill="#10b981" radius={[4, 4, 0, 0]} name="Claims" /></BarChart></ResponsiveContainer>)}</CardContent></Card>
          </div>
          {selectedPractice === "all" && practiceComparison.length > 0 && (
            <Card><CardHeader><CardTitle className="text-base">Practice Comparison ({MONTH_NAMES[selectedMonth]} {currentYear})</CardTitle></CardHeader><CardContent><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2 px-3 font-medium text-slate-600">Practice</th><th className="text-right py-2 px-3 font-medium text-slate-600">Revenue</th><th className="text-right py-2 px-3 font-medium text-slate-600">Claims</th><th className="text-right py-2 px-3 font-medium text-slate-600">Enrolled</th><th className="text-right py-2 px-3 font-medium text-slate-600">Rev/Patient</th></tr></thead><tbody>{practiceComparison.map((p: any) => (<tr key={p.practiceId} className="border-b hover:bg-slate-50"><td className="py-2 px-3 font-medium">{p.name}</td><td className="py-2 px-3 text-right text-green-600 font-medium">{formatRevenue(p.revenue)}</td><td className="py-2 px-3 text-right">{p.claims.toLocaleString()}</td><td className="py-2 px-3 text-right">{p.enrolled.toLocaleString()}</td><td className="py-2 px-3 text-right text-blue-600">{p.enrolled > 0 ? formatRevenue(Math.round(p.revenue / p.enrolled)) : "-"}</td></tr>))}<tr className="bg-slate-50 font-bold"><td className="py-2 px-3">Total</td><td className="py-2 px-3 text-right text-green-600">{formatRevenue(practiceComparison.reduce((s: number, p: any) => s + p.revenue, 0))}</td><td className="py-2 px-3 text-right">{practiceComparison.reduce((s: number, p: any) => s + p.claims, 0).toLocaleString()}</td><td className="py-2 px-3 text-right">{practiceComparison.reduce((s: number, p: any) => s + p.enrolled, 0).toLocaleString()}</td><td className="py-2 px-3 text-right text-blue-600">{practiceComparison.reduce((s: number, p: any) => s + p.enrolled, 0) > 0 ? formatRevenue(Math.round(practiceComparison.reduce((s: number, p: any) => s + p.revenue, 0) / practiceComparison.reduce((s: number, p: any) => s + p.enrolled, 0))) : "-"}</td></tr></tbody></table></div></CardContent></Card>
          )}
        </>
      )}
    </div>
  );
}

function StaffAndManagersTab({ selectedMonth: parentMonth, currentYear, selectedPractice, selectedDepartment }: { selectedMonth: string; currentYear: number; selectedPractice: string; selectedDepartment: string }) {
  const [subTab, setSubTab] = useState<"productivity" | "care-managers">("productivity");
  const [staffMonth, setStaffMonth] = useState(parentMonth);
  const [staffYear, setStaffYear] = useState(currentYear);

  const MONTHS_LIST = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  const MONTH_DISPLAY: Record<string, string> = {
    JAN:"January", FEB:"February", MAR:"March", APR:"April", MAY:"May", JUN:"June",
    JUL:"July", AUG:"August", SEP:"September", OCT:"October", NOV:"November", DEC:"December",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="flex gap-1 border-b border-slate-200 flex-1">
          {([
            { id: "productivity" as const, label: "Staff Productivity", icon: Users },
            { id: "care-managers" as const, label: "Care Manager Performance", icon: UserCheck },
          ] as const).map(t => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`flex items-center gap-1.5 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                subTab === t.id
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2 items-center pb-1">
          <select
            className="border rounded px-2.5 py-1.5 text-sm bg-white"
            value={staffMonth}
            onChange={(e) => setStaffMonth(e.target.value)}
          >
            {MONTHS_LIST.map(m => <option key={m} value={m}>{MONTH_DISPLAY[m]}</option>)}
          </select>
          <select
            className="border rounded px-2.5 py-1.5 text-sm bg-white"
            value={staffYear}
            onChange={(e) => setStaffYear(parseInt(e.target.value))}
          >
            {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>
      {subTab === "productivity" && <StaffProductivityReport selectedMonth={staffMonth} currentYear={staffYear} selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
      {subTab === "care-managers" && <CareManagerPerformanceReport selectedMonth={staffMonth} selectedYear={staffYear} selectedPractice={selectedPractice} />}
    </div>
  );
}

function StaffProductivityReport({ selectedMonth, currentYear, selectedPractice, selectedDepartment }: { selectedMonth: string; currentYear: number; selectedPractice: string; selectedDepartment: string }) {
  const [data, setData] = useState<any>({ programRows: [], staffPatients: {} });
  const [trendData, setTrendData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [trendMonths, setTrendMonths] = useState(6);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";
        const deptParam = selectedDepartment !== "all" ? `&department=${encodeURIComponent(selectedDepartment)}` : "";
        const [prodRes, trendRes] = await Promise.all([
          adminFetch(`/api/admin/analytics/staff-productivity?month=${selectedMonth}&year=${currentYear}${practiceParam}${deptParam}`),
          adminFetch(`/api/admin/analytics/staff-trends?months=${trendMonths}${practiceParam}${deptParam}`),
        ]);
        if (prodRes.ok) setData(await prodRes.json());
        if (trendRes.ok) setTrendData(await trendRes.json());
      } catch {}
      setLoading(false);
    };
    load();
  }, [selectedMonth, currentYear, selectedPractice, selectedDepartment, trendMonths]);

  const programRows = data.programRows || [];
  const staffPatientsMap: Record<string, number> = data.staffPatients || {};

  const staffMap = new Map<string, { name: string; role: string; tcId: string; totalMinutes: number; patientCount: number; logCount: number; programs: Record<string, number> }>();
  for (const row of programRows) {
    const key = row.staff_name || "Unknown";
    if (!staffMap.has(key)) staffMap.set(key, { name: key, role: row.staff_role || "Unknown", tcId: row.staff_tc_id, totalMinutes: 0, patientCount: 0, logCount: 0, programs: {} });
    const s = staffMap.get(key)!;
    s.totalMinutes += Number(row.total_minutes);
    s.logCount += Number(row.log_count);
    s.programs[row.program_type] = (s.programs[row.program_type] || 0) + Number(row.total_minutes);
  }
  Array.from(staffMap.values()).forEach(staff => {
    staff.patientCount = staffPatientsMap[staff.tcId] || 0;
  });
  const staffList = Array.from(staffMap.values()).sort((a, b) => b.totalMinutes - a.totalMinutes);
  const totalMinutes = staffList.reduce((s, st) => s + st.totalMinutes, 0);
  const totalPatients = data.totalUniquePatients || 0;

  const MONTH_ORDER = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
  const trendByMonth = new Map<string, Map<string, number>>();
  for (const row of trendData) {
    const key = `${row.month} '${String(row.year).slice(2)}`;
    if (!trendByMonth.has(key)) trendByMonth.set(key, new Map());
    trendByMonth.get(key)!.set(row.staff_name, Number(row.total_minutes));
  }
  const topStaffNames = staffList.slice(0, 8).map(s => s.name);
  const monthKeys = Array.from(trendByMonth.keys()).sort((a, b) => {
    const [am, ay] = a.split(" '"); const [bm, by] = b.split(" '");
    return (parseInt(ay) - parseInt(by)) || (MONTH_ORDER.indexOf(am) - MONTH_ORDER.indexOf(bm));
  });
  const trendChartData = monthKeys.map(mk => {
    const monthData: any = { label: mk };
    for (const name of topStaffNames) monthData[name] = Math.round((trendByMonth.get(mk)?.get(name) || 0) / 60 * 10) / 10;
    return monthData;
  });
  const staffColors = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#dc2626", "#0891b2", "#ec4899", "#84cc16"];

  const PROG_COLORS: Record<string, string> = { CCM: "#2563eb", RPM: "#7c3aed", BHI: "#059669", PCM: "#d97706", RTM: "#dc2626", APCM: "#0891b2" };

  if (loading) return <div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading staff report...</div>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Users className="w-4 h-4 text-blue-600" /><p className="text-sm text-slate-500">Active Staff</p></div><p className="text-2xl font-bold text-blue-600">{staffList.length}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Clock className="w-4 h-4 text-emerald-600" /><p className="text-sm text-slate-500">Total Hours</p></div><p className="text-2xl font-bold text-emerald-600">{Math.round(totalMinutes / 60).toLocaleString()}</p><p className="text-xs text-slate-400 mt-1">Avg {staffList.length > 0 ? Math.round(totalMinutes / 60 / staffList.length) : 0}h per staff</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Heart className="w-4 h-4 text-purple-600" /><p className="text-sm text-slate-500">Patients Served</p></div><p className="text-2xl font-bold text-purple-600">{totalPatients.toLocaleString()}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Activity className="w-4 h-4 text-amber-600" /><p className="text-sm text-slate-500">Avg Min/Patient</p></div><p className="text-2xl font-bold text-amber-600">{totalPatients > 0 ? Math.round(totalMinutes / totalPatients) : 0}</p></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Staff Hours by Person ({MONTH_NAMES[selectedMonth]} {currentYear})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-slate-50">
                <th className="text-left py-2 px-3 font-medium">Staff Member</th>
                <th className="text-left py-2 px-3 font-medium">Role</th>
                <th className="text-right py-2 px-3 font-medium">Hours</th>
                <th className="text-right py-2 px-3 font-medium">Patients</th>
                <th className="text-right py-2 px-3 font-medium">Min/Patient</th>
                <th className="text-right py-2 px-3 font-medium">Entries</th>
                <th className="text-left py-2 px-3 font-medium">Program Mix</th>
              </tr></thead>
              <tbody>
                {staffList.map((s, i) => {
                  const hours = Math.round(s.totalMinutes / 60 * 10) / 10;
                  const minPerPatient = s.patientCount > 0 ? Math.round(s.totalMinutes / s.patientCount) : 0;
                  return (
                    <tr key={i} className="border-b hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium">{s.name}</td>
                      <td className="py-2 px-3 text-slate-500 text-xs">{s.role}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-medium">{hours.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{s.patientCount.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{minPerPatient}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-500">{s.logCount.toLocaleString()}</td>
                      <td className="py-2 px-3">
                        <div className="flex gap-1 flex-wrap">
                          {Object.entries(s.programs).sort((a, b) => b[1] - a[1]).map(([prog, mins]) => (
                            <span key={prog} className="px-1.5 py-0.5 rounded text-[10px] font-medium" style={{ backgroundColor: `${PROG_COLORS[prog] || "#64748b"}15`, color: PROG_COLORS[prog] || "#64748b" }}>
                              {prog}: {Math.round(mins / 60 * 10) / 10}h
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr className="bg-slate-100 font-bold">
                <td className="py-2 px-3">Total ({staffList.length})</td>
                <td className="py-2 px-3"></td>
                <td className="py-2 px-3 text-right">{Math.round(totalMinutes / 60 * 10) / 10}</td>
                <td className="py-2 px-3 text-right">{totalPatients.toLocaleString()}</td>
                <td className="py-2 px-3 text-right">{totalPatients > 0 ? Math.round(totalMinutes / totalPatients) : 0}</td>
                <td className="py-2 px-3 text-right">{staffList.reduce((s, st) => s + st.logCount, 0).toLocaleString()}</td>
                <td className="py-2 px-3"></td>
              </tr></tfoot>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Staff Hours Trend (Top 8)</CardTitle>
            <div className="flex gap-1">{[3, 6, 12].map(m => <Button key={m} variant={trendMonths === m ? "default" : "outline"} size="sm" onClick={() => setTrendMonths(m)}>{m}mo</Button>)}</div>
          </div>
        </CardHeader>
        <CardContent>
          {trendChartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No trend data available.</p> : (
            <ResponsiveContainer width="100%" height={350}>
              <LineChart data={trendChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis fontSize={11} label={{ value: "Hours", angle: -90, position: "insideLeft", style: { fontSize: 11 } }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {topStaffNames.map((name, i) => <Line key={name} type="monotone" dataKey={name} stroke={staffColors[i % staffColors.length]} strokeWidth={2} dot={{ r: 2 }} />)}
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function PatientEngagementReport({ selectedMonth, currentYear, selectedPractice, selectedDepartment }: { selectedMonth: string; currentYear: number; selectedPractice: string; selectedDepartment: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";
        const deptParam = selectedDepartment !== "all" ? `&department=${encodeURIComponent(selectedDepartment)}` : "";
        const res = await adminFetch(`/api/admin/analytics/patient-engagement?month=${selectedMonth}&year=${currentYear}${practiceParam}${deptParam}`);
        if (res.ok) setData(await res.json());
      } catch {}
      setLoading(false);
    };
    load();
  }, [selectedMonth, currentYear, selectedPractice, selectedDepartment]);

  if (loading) return <div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading patient engagement...</div>;
  if (!data) return <p className="text-sm text-slate-500 py-8 text-center">No data available.</p>;

  const { uniquePatients, totalMinutes, avgMinutesPerPatient, meetingThreshold, belowThreshold, minutesBuckets, topPatients } = data;
  const thresholdPct = (meetingThreshold + belowThreshold) > 0 ? Math.round((meetingThreshold / (meetingThreshold + belowThreshold)) * 100) : 0;

  const bucketData = [
    { range: "< 10 min", count: minutesBuckets.under10, color: "#ef4444" },
    { range: "10-19 min", count: minutesBuckets.ten_to_20, color: "#f59e0b" },
    { range: "20-39 min", count: minutesBuckets.twenty_to_40, color: "#10b981" },
    { range: "40-59 min", count: minutesBuckets.forty_to_60, color: "#2563eb" },
    { range: "60+ min", count: minutesBuckets.over60, color: "#7c3aed" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Heart className="w-4 h-4 text-purple-600" /><p className="text-sm text-slate-500">Patients with Activity</p></div><p className="text-2xl font-bold text-purple-600">{uniquePatients.toLocaleString()}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Clock className="w-4 h-4 text-blue-600" /><p className="text-sm text-slate-500">Avg Minutes/Patient</p></div><p className="text-2xl font-bold text-blue-600">{avgMinutesPerPatient}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><CheckCircle2 className="w-4 h-4 text-emerald-600" /><p className="text-sm text-slate-500">Meeting Threshold</p></div><p className="text-2xl font-bold text-emerald-600">{meetingThreshold.toLocaleString()}</p><p className="text-xs text-slate-400 mt-1">{thresholdPct}% of enrollments</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><AlertCircle className="w-4 h-4 text-amber-600" /><p className="text-sm text-slate-500">Below Threshold</p></div><p className="text-2xl font-bold text-amber-600">{belowThreshold.toLocaleString()}</p><p className="text-xs text-slate-400 mt-1">{100 - thresholdPct}% need more time</p></CardContent></Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Time Distribution per Patient</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={bucketData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="range" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="count" name="Patients">
                  {bucketData.map((entry, i) => (
                    <rect key={i} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="flex gap-2 flex-wrap mt-3">
              {bucketData.map(b => (
                <div key={b.range} className="flex items-center gap-1.5 text-xs">
                  <div className="w-3 h-3 rounded" style={{ backgroundColor: b.color }} />
                  <span className="text-slate-600">{b.range}: {b.count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Threshold Compliance</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="flex-1">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-emerald-700 font-medium">Meeting Threshold (20+ min)</span>
                    <span className="font-bold">{thresholdPct}%</span>
                  </div>
                  <div className="w-full h-4 bg-slate-200 rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${thresholdPct}%` }} />
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4">
                <div className="bg-emerald-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-emerald-700">{meetingThreshold}</p>
                  <p className="text-xs text-emerald-600">Billable enrollments</p>
                </div>
                <div className="bg-amber-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-amber-700">{belowThreshold}</p>
                  <p className="text-xs text-amber-600">Below minimum</p>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-2">Based on CMS minimum thresholds: CCM/RPM/BHI/RTM = 20 min, PCM = 30 min</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Top 10 Patients by Time ({MONTH_NAMES[selectedMonth]} {currentYear})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-slate-50">
                <th className="text-left py-2 px-3 font-medium">#</th>
                <th className="text-left py-2 px-3 font-medium">Patient ID</th>
                <th className="text-left py-2 px-3 font-medium">Patient Name</th>
                <th className="text-left py-2 px-3 font-medium">Care Manager</th>
                <th className="text-right py-2 px-3 font-medium">Total Minutes</th>
                <th className="text-right py-2 px-3 font-medium">Hours</th>
                <th className="text-left py-2 px-3 font-medium">Status</th>
              </tr></thead>
              <tbody>
                {topPatients.map((p: any, i: number) => (
                  <tr key={i} className="border-b hover:bg-slate-50">
                    <td className="py-2 px-3 text-slate-400">{i + 1}</td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-500">{p.patientTcId}</td>
                    <td className="py-2 px-3 font-medium">{p.patientName ?? <span className="text-slate-400 text-xs">—</span>}</td>
                    <td className="py-2 px-3 text-sm text-slate-600">{p.careManager ?? <span className="text-slate-400 text-xs">—</span>}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-medium">{p.totalMinutes}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{Math.round(p.totalMinutes / 60 * 10) / 10}</td>
                    <td className="py-2 px-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${p.totalMinutes >= 20 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {p.totalMinutes >= 20 ? "Billable" : "Below Threshold"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ProgramPerformanceReport({ selectedPractice, selectedDepartment }: { selectedPractice: string; selectedDepartment: string }) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [trendMonths, setTrendMonths] = useState(6);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";
        const deptParam = selectedDepartment !== "all" ? `&department=${encodeURIComponent(selectedDepartment)}` : "";
        const res = await adminFetch(`/api/admin/analytics/program-performance?months=${trendMonths}${practiceParam}${deptParam}`);
        if (res.ok) setData(await res.json());
      } catch {}
      setLoading(false);
    };
    load();
  }, [selectedPractice, selectedDepartment, trendMonths]);

  const PROG_COLORS: Record<string, string> = { CCM: "#2563eb", RPM: "#7c3aed", BHI: "#059669", PCM: "#d97706", RTM: "#dc2626", APCM: "#0891b2" };
  const MONTH_ORDER = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];

  const programTotals = new Map<string, { minutes: number; patients: number; staff: number; logs: number }>();
  for (const row of data) {
    const prog = row.program_type;
    if (!programTotals.has(prog)) programTotals.set(prog, { minutes: 0, patients: 0, staff: 0, logs: 0 });
    const p = programTotals.get(prog)!;
    p.minutes += Number(row.total_minutes);
    p.patients = Math.max(p.patients, Number(row.patient_count));
    p.staff = Math.max(p.staff, Number(row.staff_count));
    p.logs += Number(row.log_count);
  }
  const programs = Array.from(programTotals.entries()).sort((a, b) => b[1].minutes - a[1].minutes);

  const monthMap = new Map<string, Record<string, number>>();
  for (const row of data) {
    const key = `${row.month} '${String(row.year).slice(2)}`;
    if (!monthMap.has(key)) monthMap.set(key, {});
    monthMap.get(key)![row.program_type] = (monthMap.get(key)![row.program_type] || 0) + Math.round(Number(row.total_minutes) / 60);
  }
  const sortedMonths = Array.from(monthMap.keys()).sort((a, b) => {
    const [am, ay] = a.split(" '"); const [bm, by] = b.split(" '");
    return (parseInt(ay) - parseInt(by)) || (MONTH_ORDER.indexOf(am) - MONTH_ORDER.indexOf(bm));
  });
  const programTrendData = sortedMonths.map(mk => ({ label: mk, ...monthMap.get(mk) }));
  const allPrograms = Array.from(new Set(data.map((r: any) => r.program_type)));

  if (loading) return <div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading program report...</div>;

  return (
    <div className="space-y-6">
      <div className="flex gap-2 justify-end">
        {[3, 6, 12].map(m => <Button key={m} variant={trendMonths === m ? "default" : "outline"} size="sm" onClick={() => setTrendMonths(m)}>{m} Months</Button>)}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {programs.map(([prog, totals]) => (
          <Card key={prog}>
            <CardContent className="pt-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: PROG_COLORS[prog] || "#64748b" }} />
                <p className="text-sm font-bold">{prog}</p>
              </div>
              <p className="text-xl font-bold">{Math.round(totals.minutes / 60).toLocaleString()}h</p>
              <div className="mt-2 space-y-1 text-xs text-slate-500">
                <p>{totals.patients.toLocaleString()} patients (peak)</p>
                <p>{totals.staff.toLocaleString()} staff (peak)</p>
                <p>{totals.patients > 0 ? Math.round(totals.minutes / totals.patients) : 0} avg min/patient</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Hours by Program (Trend)</CardTitle></CardHeader>
        <CardContent>
          {programTrendData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No data available.</p> : (
            <ResponsiveContainer width="100%" height={350}>
              <BarChart data={programTrendData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={11} />
                <YAxis fontSize={11} label={{ value: "Hours", angle: -90, position: "insideLeft", style: { fontSize: 11 } }} />
                <Tooltip />
                <Legend />
                {allPrograms.map(prog => <Bar key={prog} dataKey={prog} stackId="a" fill={PROG_COLORS[prog] || "#64748b"} name={prog} />)}
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function PracticeDeepDiveReport({ selectedMonth, currentYear }: { selectedMonth: string; currentYear: number }) {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await adminFetch(`/api/admin/analytics/practice-deep-dive?month=${selectedMonth}&year=${currentYear}`);
        if (res.ok) setData(await res.json());
      } catch {}
      setLoading(false);
    };
    load();
  }, [selectedMonth, currentYear]);

  const PROG_COLORS: Record<string, string> = { CCM: "#2563eb", RPM: "#7c3aed", BHI: "#059669", PCM: "#d97706", RTM: "#dc2626", APCM: "#0891b2" };
  const totalMinutes = data.reduce((s, p) => s + p.totalMinutes, 0);
  const totalPatients = data.reduce((s, p) => s + p.patientCount, 0);
  const totalStaff = data.reduce((s, p) => s + p.staffCount, 0);

  const chartData = data.map(p => ({ name: p.practiceName.length > 20 ? p.practiceName.slice(0, 20) + "..." : p.practiceName, hours: Math.round(p.totalMinutes / 60), patients: p.patientCount, staff: p.staffCount }));

  if (loading) return <div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading practice report...</div>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Building2 className="w-4 h-4 text-blue-600" /><p className="text-sm text-slate-500">Active Practices</p></div><p className="text-2xl font-bold text-blue-600">{data.length}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Clock className="w-4 h-4 text-emerald-600" /><p className="text-sm text-slate-500">Total Hours</p></div><p className="text-2xl font-bold text-emerald-600">{Math.round(totalMinutes / 60).toLocaleString()}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Heart className="w-4 h-4 text-purple-600" /><p className="text-sm text-slate-500">Total Patients</p></div><p className="text-2xl font-bold text-purple-600">{totalPatients.toLocaleString()}</p></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="flex items-center gap-2 mb-1"><Users className="w-4 h-4 text-amber-600" /><p className="text-sm text-slate-500">Total Staff</p></div><p className="text-2xl font-bold text-amber-600">{totalStaff}</p></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Hours by Practice ({MONTH_NAMES[selectedMonth]} {currentYear})</CardTitle></CardHeader>
        <CardContent>
          {chartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No data available.</p> : (
            <ResponsiveContainer width="100%" height={Math.max(250, data.length * 45)}>
              <BarChart data={chartData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={11} width={160} />
                <Tooltip />
                <Bar dataKey="hours" fill="#2563eb" radius={[0, 4, 4, 0]} name="Hours" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Practice Detail Comparison</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-slate-50">
                <th className="text-left py-2 px-3 font-medium">Practice</th>
                <th className="text-right py-2 px-3 font-medium">Hours</th>
                <th className="text-right py-2 px-3 font-medium">Patients</th>
                <th className="text-right py-2 px-3 font-medium">Staff</th>
                <th className="text-right py-2 px-3 font-medium">Avg Min/Patient</th>
                <th className="text-right py-2 px-3 font-medium">Entries</th>
                <th className="text-left py-2 px-3 font-medium">Programs</th>
              </tr></thead>
              <tbody>
                {data.map((p, i) => (
                  <tr key={i} className="border-b hover:bg-slate-50">
                    <td className="py-2 px-3 font-medium">{p.practiceName}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{Math.round(p.totalMinutes / 60).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{p.patientCount.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{p.staffCount}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{p.avgMinutesPerPatient}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-500">{p.logCount.toLocaleString()}</td>
                    <td className="py-2 px-3">
                      <div className="flex gap-1 flex-wrap">
                        {p.programs.map((pr: any) => (
                          <span key={pr.program} className="px-1.5 py-0.5 rounded text-[10px] font-medium" style={{ backgroundColor: `${PROG_COLORS[pr.program] || "#64748b"}15`, color: PROG_COLORS[pr.program] || "#64748b" }}>
                            {pr.program}: {Math.round(pr.minutes / 60)}h / {pr.patients}pts
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="bg-slate-100 font-bold">
                <td className="py-2 px-3">Total ({data.length})</td>
                <td className="py-2 px-3 text-right">{Math.round(totalMinutes / 60).toLocaleString()}</td>
                <td className="py-2 px-3 text-right">{totalPatients.toLocaleString()}</td>
                <td className="py-2 px-3 text-right">{totalStaff}</td>
                <td className="py-2 px-3 text-right">{totalPatients > 0 ? Math.round(totalMinutes / totalPatients) : 0}</td>
                <td className="py-2 px-3 text-right">{data.reduce((s, p) => s + p.logCount, 0).toLocaleString()}</td>
                <td className="py-2 px-3"></td>
              </tr></tfoot>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function TimeDistributionReport({ selectedMonth, currentYear, selectedPractice, selectedDepartment }: { selectedMonth: string; currentYear: number; selectedPractice: string; selectedDepartment: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";
        const deptParam = selectedDepartment !== "all" ? `&department=${encodeURIComponent(selectedDepartment)}` : "";
        const res = await adminFetch(`/api/admin/analytics/time-distribution?month=${selectedMonth}&year=${currentYear}${practiceParam}${deptParam}`);
        if (res.ok) setData(await res.json());
      } catch {}
      setLoading(false);
    };
    load();
  }, [selectedMonth, currentYear, selectedPractice, selectedDepartment]);

  const PROG_COLORS: Record<string, string> = { CCM: "#2563eb", RPM: "#7c3aed", BHI: "#059669", PCM: "#d97706", RTM: "#dc2626", APCM: "#0891b2" };

  if (loading) return <div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading time analysis...</div>;
  if (!data) return <p className="text-sm text-slate-500 py-8 text-center">No data available.</p>;

  const { byDayOfWeek, byProgram, byRole } = data;
  const dayChartData = (byDayOfWeek || []).map((d: any) => ({ ...d, hours: Math.round(d.totalMinutes / 60) }));
  const totalMinutes = (byProgram || []).reduce((s: number, p: any) => s + p.totalMinutes, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle className="text-base">Hours by Day of Week</CardTitle></CardHeader>
          <CardContent>
            {dayChartData.length === 0 ? <p className="text-sm text-slate-500 py-8 text-center">No day-of-week data.</p> : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={dayChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="day" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip formatter={(v: number) => [`${v} hours`, "Hours"]} />
                  <Bar dataKey="hours" fill="#2563eb" radius={[4, 4, 0, 0]} name="Hours" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Program Mix</CardTitle></CardHeader>
          <CardContent>
            <div className="space-y-3">
              {(byProgram || []).map((p: any) => {
                const pct = totalMinutes > 0 ? Math.round((p.totalMinutes / totalMinutes) * 100) : 0;
                return (
                  <div key={p.program}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium" style={{ color: PROG_COLORS[p.program] || "#64748b" }}>{p.program}</span>
                      <span className="text-slate-600">{Math.round(p.totalMinutes / 60)}h ({pct}%)</span>
                    </div>
                    <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: PROG_COLORS[p.program] || "#64748b" }} />
                    </div>
                    <div className="flex justify-between text-xs text-slate-400 mt-0.5">
                      <span>{p.patientCount} patients</span>
                      <span>{p.staffCount} staff</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Hours by Role</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-slate-50">
                <th className="text-left py-2 px-3 font-medium">Role</th>
                <th className="text-right py-2 px-3 font-medium">Hours</th>
                <th className="text-right py-2 px-3 font-medium">% of Total</th>
                <th className="text-right py-2 px-3 font-medium">Staff</th>
                <th className="text-right py-2 px-3 font-medium">Patients</th>
                <th className="text-right py-2 px-3 font-medium">Avg Hours/Staff</th>
              </tr></thead>
              <tbody>
                {(byRole || []).map((r: any, i: number) => {
                  const hours = Math.round(r.totalMinutes / 60);
                  const pct = totalMinutes > 0 ? Math.round((r.totalMinutes / totalMinutes) * 100) : 0;
                  const avgHrs = r.staffCount > 0 ? Math.round(r.totalMinutes / 60 / r.staffCount) : 0;
                  return (
                    <tr key={i} className="border-b hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium">{r.role}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{hours.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right">
                        <div className="flex items-center gap-1.5 justify-end">
                          <div className="w-12 h-2 bg-slate-200 rounded-full overflow-hidden"><div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} /></div>
                          <span className="text-xs">{pct}%</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">{r.staffCount}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{r.patientCount.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right tabular-nums">{avgHrs}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Day-of-Week Activity Detail</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-slate-50">
                <th className="text-left py-2 px-3 font-medium">Day</th>
                <th className="text-right py-2 px-3 font-medium">Hours</th>
                <th className="text-right py-2 px-3 font-medium">Log Entries</th>
                <th className="text-right py-2 px-3 font-medium">Patients</th>
                <th className="text-right py-2 px-3 font-medium">Avg Min/Entry</th>
              </tr></thead>
              <tbody>
                {dayChartData.map((d: any, i: number) => (
                  <tr key={i} className="border-b hover:bg-slate-50">
                    <td className="py-2 px-3 font-medium">{d.day}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{d.hours.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{d.logCount.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{d.patientCount.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{d.logCount > 0 ? Math.round(d.totalMinutes / d.logCount) : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function CareManagerPerformanceReport({ selectedMonth, selectedYear, selectedPractice }: { selectedMonth: string; selectedYear: number; selectedPractice: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sortKey, setSortKey] = useState<string>("capturedLynkCents");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const MONTH_ABBR_TO_NUM: Record<string, string> = {
    JAN:"01", FEB:"02", MAR:"03", APR:"04", MAY:"05", JUN:"06",
    JUL:"07", AUG:"08", SEP:"09", OCT:"10", NOV:"11", DEC:"12",
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const practiceParam = selectedPractice !== "all" ? `&practiceId=${selectedPractice}` : "";
        const monthParam = `${selectedYear}-${MONTH_ABBR_TO_NUM[selectedMonth] ?? "01"}`;
        const res = await adminFetch(`/api/admin/analytics/care-managers?month=${monthParam}${practiceParam}`);
        if (res.ok) setData(await res.json());
      } catch {}
      setLoading(false);
    };
    load();
  }, [selectedMonth, selectedYear, selectedPractice]);

  function getSortVal(cm: any, key: string) {
    if (key === "phScore") return cm.populationHealth?.score ?? 0;
    return cm[key] ?? 0;
  }

  function toggleSort(key: string) {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("desc"); }
  }

  const fmtDollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

  function scoreBg(s: number) { return s >= 75 ? "bg-emerald-100 text-emerald-700" : s >= 50 ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"; }
  function scoreBar(s: number) { return s >= 75 ? "bg-emerald-500" : s >= 50 ? "bg-amber-400" : "bg-rose-500"; }
  function scoreText(s: number) { return s >= 75 ? "text-emerald-600" : s >= 50 ? "text-amber-600" : "text-rose-600"; }
  function effText(s: number) { return s >= 80 ? "text-emerald-600" : s >= 60 ? "text-amber-600" : "text-rose-600"; }
  function effBar(s: number) { return s >= 80 ? "bg-emerald-500" : s >= 60 ? "bg-amber-400" : "bg-rose-500"; }

  if (loading) return <div className="flex items-center justify-center py-12 text-slate-500"><Loader2 className="w-5 h-5 animate-spin mr-2" />Loading care manager data…</div>;
  if (!data?.careManagers?.length) return <p className="text-sm text-slate-500 py-8 text-center">No care manager data for this period.</p>;

  const cms: any[] = [...data.careManagers].sort((a, b) => {
    const va = getSortVal(a, sortKey);
    const vb = getSortVal(b, sortKey);
    const cmp = typeof va === "string" ? va.localeCompare(vb) : va - vb;
    return sortDir === "asc" ? cmp : -cmp;
  });

  const totals = cms.reduce((acc, cm) => ({
    patients: acc.patients + cm.patientCount,
    entries: acc.entries + cm.programEntries,
    captured: acc.captured + cm.capturedLynkCents,
    atRisk: acc.atRisk + cm.atRiskLynkCents,
    critical: acc.critical + cm.critical,
    warning: acc.warning + cm.warning,
    complete: acc.complete + cm.complete,
  }), { patients: 0, entries: 0, captured: 0, atRisk: 0, critical: 0, warning: 0, complete: 0 });

  const totalEfficiency = totals.captured + totals.atRisk > 0
    ? Math.round(totals.captured / (totals.captured + totals.atRisk) * 100) : 100;

  const avgPhScore = cms.length > 0
    ? Math.round(cms.reduce((s, cm) => s + (cm.populationHealth?.score ?? 0), 0) / cms.length) : 0;

  function SortTh({ label, k, right = false, title }: { label: string; k: string; right?: boolean; title?: string }) {
    return (
      <th
        title={title}
        className={`py-2.5 px-3 text-xs font-semibold text-slate-500 cursor-pointer select-none whitespace-nowrap ${right ? "text-right" : "text-left"}`}
        onClick={() => toggleSort(k)}
      >
        <span className="inline-flex items-center gap-1">
          {label}
          <ArrowUpDown className={`w-3 h-3 ${sortKey === k ? "text-blue-600" : "text-slate-300"}`} />
        </span>
      </th>
    );
  }

  const PH_DIMENSIONS = [
    { key: "careGapScore", label: "Care Gap Closure", weight: "30%", desc: "closed / total care gap tasks", closedKey: "careGapClosed", totalKey: "careGapTotal" },
    { key: "sdohScore", label: "SDOH Screening", weight: "20%", desc: "patients with SDOH assessment", closedKey: "sdohScreened", totalKey: "sdohTotal" },
    { key: "bhiScore", label: "BHI Screening (PHQ-9/GAD-7)", weight: "20%", desc: "patients screened", closedKey: "bhiScreened", totalKey: "bhiTotal" },
    { key: "riskScore", label: "Panel Risk Composition", weight: "15%", desc: "low / low+medium risk patients", closedKey: null, totalKey: null },
    { key: "retentionScore", label: "Patient Retention", weight: "15%", desc: "enrolled / total enrollments", closedKey: "enrolled", totalKey: "retentionTotal" },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 mb-0.5">Total Captured (Lynk)</p>
            <p className="text-xl font-bold text-violet-700">{fmtDollars(totals.captured)}</p>
            <p className="text-xs text-slate-400">{cms.length} care managers</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 mb-0.5">At-Risk Revenue (≤15 min)</p>
            <p className="text-xl font-bold text-rose-600">{fmtDollars(totals.atRisk)}</p>
            <p className="text-xs text-slate-400">{totals.warning + totals.critical} patients near tier</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 mb-0.5">Billing Efficiency</p>
            <p className={`text-xl font-bold ${effText(totalEfficiency)}`}>{totalEfficiency}%</p>
            <p className="text-xs text-slate-400">Captured ÷ (Captured + At-Risk)</p>
          </CardContent>
        </Card>
        <Card className={`border-2 ${avgPhScore >= 75 ? "border-emerald-200 bg-emerald-50" : avgPhScore >= 50 ? "border-amber-200 bg-amber-50" : "border-rose-200 bg-rose-50"}`}>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 mb-0.5">Avg Population Health Score</p>
            <p className={`text-xl font-bold ${scoreText(avgPhScore)}`}>{avgPhScore}<span className="text-sm font-normal">/100</span></p>
            <p className="text-xs text-slate-400">Across {cms.length} managers</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 mb-0.5">Ready to Bill Now (≤5 min)</p>
            <p className="text-xl font-bold text-red-600">{totals.critical}</p>
            <p className="text-xs text-slate-400">patients across all managers</p>
          </CardContent>
        </Card>
      </div>

      {/* Dual bar comparison */}
      <Card className="border-slate-200">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm font-semibold text-slate-700">Billing Efficiency vs. Population Health Score</CardTitle>
          <p className="text-xs text-slate-400 mt-0.5">Each row shows both dimensions side-by-side. A manager may score high on one but need coaching on the other.</p>
        </CardHeader>
        <CardContent className="px-4 pb-4 space-y-3">
          {[...cms].filter(cm => cm.name !== "Unassigned").sort((a, b) => (b.populationHealth?.score ?? 0) - (a.populationHealth?.score ?? 0)).map((cm) => {
            const ph = cm.populationHealth?.score ?? 0;
            return (
              <div key={cm.name} className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-700 w-44 shrink-0 truncate">{cm.name}</span>
                </div>
                <div className="flex items-center gap-2 pl-46">
                  <span className="text-[10px] text-slate-400 w-20 shrink-0">Health</span>
                  <div className="flex-1 bg-slate-100 rounded-full h-2">
                    <div className={`h-full rounded-full ${scoreBar(ph)}`} style={{ width: `${ph}%` }} />
                  </div>
                  <span className={`text-[10px] font-semibold w-8 text-right ${scoreText(ph)}`}>{ph}%</span>
                </div>
                <div className="flex items-center gap-2 pl-46">
                  <span className="text-[10px] text-slate-400 w-20 shrink-0">Billing eff.</span>
                  <div className="flex-1 bg-slate-100 rounded-full h-2">
                    <div className={`h-full rounded-full ${effBar(cm.efficiencyPct)}`} style={{ width: `${cm.efficiencyPct}%` }} />
                  </div>
                  <span className={`text-[10px] font-semibold w-8 text-right ${effText(cm.efficiencyPct)}`}>{cm.efficiencyPct}%</span>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Detailed sortable table with expandable health breakdown */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-2 pt-4 px-4">
          <CardTitle className="text-sm font-semibold text-slate-700">Detailed Performance Table</CardTitle>
          <p className="text-xs text-slate-400 mt-0.5">Click any row to expand its population health breakdown. Click column headers to sort.</p>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50">
                  <SortTh label="Care Manager" k="name" />
                  <SortTh label="Patients" k="patientCount" right />
                  <SortTh label="Avg Min" k="avgMinutes" right />
                  <SortTh label="≤5 min" k="critical" right />
                  <SortTh label="≤15 min" k="warning" right />
                  <SortTh label="Captured (Lynk)" k="capturedLynkCents" right />
                  <SortTh label="At-Risk (Lynk)" k="atRiskLynkCents" right />
                  <SortTh label="Billing Eff." k="efficiencyPct" right />
                  <SortTh label="Health Score" k="phScore" right title="Population Health Score (0–100): Care Gap Closure 30% + SDOH 20% + BHI Screening 20% + Risk Composition 15% + Retention 15%" />
                </tr>
              </thead>
              <tbody>
                {cms.map((cm) => {
                  const ph = cm.populationHealth ?? {};
                  const isExpanded = expandedRow === cm.name;
                  return (
                    <>
                      <tr
                        key={cm.name}
                        className="border-b border-slate-50 hover:bg-slate-50 cursor-pointer transition-colors"
                        onClick={() => setExpandedRow(isExpanded ? null : cm.name)}
                      >
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                              <span className="text-[10px] font-bold text-blue-700">{cm.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}</span>
                            </div>
                            <div>
                              <span className="font-medium text-slate-800 text-sm">{cm.name}</span>
                              <span className="ml-1.5 text-[10px] text-slate-400">{isExpanded ? "▲" : "▼"}</span>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-700">{cm.patientCount}</td>
                        <td className="py-3 px-3 text-right tabular-nums text-slate-600">{cm.avgMinutes} min</td>
                        <td className="py-3 px-3 text-right">
                          {cm.critical > 0 ? <span className="text-xs font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">{cm.critical}</span> : <span className="text-xs text-slate-300">—</span>}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {cm.warning > 0 ? <span className="text-xs font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">{cm.warning}</span> : <span className="text-xs text-slate-300">—</span>}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-violet-700">{fmtDollars(cm.capturedLynkCents)}</td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-rose-600">{fmtDollars(cm.atRiskLynkCents)}</td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <div className="w-12 bg-slate-100 rounded-full h-1.5 overflow-hidden hidden lg:block">
                              <div className={`h-full rounded-full ${effBar(cm.efficiencyPct)}`} style={{ width: `${cm.efficiencyPct}%` }} />
                            </div>
                            <span className={`text-xs font-bold tabular-nums ${effText(cm.efficiencyPct)}`}>{cm.efficiencyPct}%</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${scoreBg(ph.score ?? 0)}`}>{ph.score ?? "—"}</span>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${cm.name}-expanded`} className="bg-slate-50 border-b border-slate-100">
                          <td colSpan={9} className="px-4 py-4">
                            <div className="space-y-2">
                              <p className="text-xs font-semibold text-slate-600 mb-3 flex items-center gap-1.5">
                                <UserCheck className="w-3.5 h-3.5" /> Population Health Breakdown — {cm.name}
                                <span className="font-normal text-slate-400 ml-1">Overall score: <strong className={scoreText(ph.score ?? 0)}>{ph.score ?? 0}/100</strong></span>
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                                {PH_DIMENSIONS.map((dim) => {
                                  const score = ph[dim.key] ?? 0;
                                  const closed = dim.closedKey ? (ph[dim.closedKey] ?? 0) : null;
                                  const total = dim.totalKey ? (ph[dim.totalKey] ?? 0) : null;
                                  const riskDetail = dim.key === "riskScore"
                                    ? `${ph.lowRisk ?? 0}L / ${ph.medRisk ?? 0}M / ${ph.highRisk ?? 0}H`
                                    : null;
                                  return (
                                    <div key={dim.key} className="bg-white border border-slate-200 rounded-lg p-3">
                                      <div className="flex items-start justify-between mb-1.5">
                                        <p className="text-[10px] font-semibold text-slate-600 leading-tight">{dim.label}</p>
                                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${scoreBg(score)}`}>{score}%</span>
                                      </div>
                                      <div className="w-full bg-slate-100 rounded-full h-1.5 mb-1.5">
                                        <div className={`h-full rounded-full ${scoreBar(score)}`} style={{ width: `${score}%` }} />
                                      </div>
                                      {riskDetail ? (
                                        <p className="text-[10px] text-slate-400">{riskDetail}</p>
                                      ) : closed !== null && total !== null ? (
                                        <p className="text-[10px] text-slate-400">{closed} / {total} {dim.desc}</p>
                                      ) : null}
                                      <p className="text-[10px] text-slate-300 mt-0.5">weight {dim.weight}</p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                  <td className="py-2.5 px-3 text-xs text-slate-600">TOTAL / AVG</td>
                  <td className="py-2.5 px-3 text-right text-xs tabular-nums text-slate-700">{totals.patients}</td>
                  <td className="py-2.5 px-3 text-right text-xs text-slate-400">—</td>
                  <td className="py-2.5 px-3 text-right text-xs text-red-600">{totals.critical}</td>
                  <td className="py-2.5 px-3 text-right text-xs text-amber-600">{totals.warning}</td>
                  <td className="py-2.5 px-3 text-right text-xs font-bold text-violet-700">{fmtDollars(totals.captured)}</td>
                  <td className="py-2.5 px-3 text-right text-xs font-bold text-rose-600">{fmtDollars(totals.atRisk)}</td>
                  <td className="py-2.5 px-3 text-right text-xs font-bold text-emerald-600">{totalEfficiency}%</td>
                  <td className="py-2.5 px-3 text-right">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${scoreBg(avgPhScore)}`}>{avgPhScore}</span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function FinancePage({ practices, currentMonth, currentYear, lynkPracticeId, departmentsByPractice, selectedPractice, selectedDepartment }: {
  practices: Practice[];
  currentMonth: string;
  currentYear: number;
  lynkPracticeId: number | null;
  departmentsByPractice: Record<number, string[]>;
  selectedPractice: string;
  selectedDepartment: string;
}) {
  const [financeTab, setFinanceTab] = useState<"invoices" | "billing" | "era" | "analytics">("invoices");

  const tabs = [
    { id: "invoices" as const, label: "Invoices", icon: FileCheck },
    { id: "billing" as const, label: "Billing Codes", icon: Receipt },
    { id: "era" as const, label: "ERA / EOB", icon: FileSpreadsheet },
    { id: "analytics" as const, label: "Revenue Analytics", icon: TrendingUp },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 bg-slate-100 rounded-lg p-1">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setFinanceTab(tab.id)}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-md text-sm font-medium transition-colors ${
                financeTab === tab.id
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {financeTab === "invoices" && <InvoicesTab />}
      {financeTab === "billing" && <BillingCodesTab />}
      {financeTab === "era" && <EraTab practices={practices} currentMonth={currentMonth} currentYear={currentYear} lynkPracticeId={lynkPracticeId} departmentsByPractice={departmentsByPractice} />}
      {financeTab === "analytics" && <AnalyticsTab selectedMonth={currentMonth} currentYear={currentYear} selectedPractice={selectedPractice} selectedDepartment={selectedDepartment} />}
    </div>
  );
}

// ── Phone Setup (Admin) ────────────────────────────────────────────────────
function PhoneSetupAdmin({ practiceId }: { practiceId?: number } = {}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    twilioPhoneNumber: "",
    phoneLabel: "Main Outreach Line",
    cnamDisplayName: "",
    isDefaultOutbound: true,
    inboundRouting: "ring_assigned_user",
  });

  const phoneQueryKey = practiceId
    ? ["/api/voice/clinic-phones", practiceId]
    : ["/api/voice/clinic-phones"];

  const { data, isLoading, refetch } = useQuery<any>({
    queryKey: phoneQueryKey,
    queryFn: async () => {
      const url = practiceId
        ? `/api/voice/clinic-phones?practiceId=${practiceId}`
        : "/api/voice/clinic-phones";
      const r = await adminFetch(url);
      return r.json();
    },
    refetchOnWindowFocus: false,
  });
  const phones: any[] = (data as any)?.clinicPhones || [];

  const addPhone = useMutation({
    mutationFn: () => apiRequest("POST", "/api/voice/clinic-phones", {
      twilioPhoneNumber: form.twilioPhoneNumber,
      phoneLabel: form.phoneLabel || "Main Outreach Line",
      cnamDisplayName: form.cnamDisplayName || null,
      isDefaultOutbound: form.isDefaultOutbound,
      inboundRouting: form.inboundRouting,
      ...(practiceId ? { clinicId: practiceId } : {}),
    }).then((r: Response) => r.json()),
    onSuccess: (res: any) => {
      if (!res.success) {
        toast({ title: "Error", description: res.message, variant: "destructive" });
        return;
      }
      toast({ title: "Phone number added", description: `${form.twilioPhoneNumber} is now configured.` });
      qc.invalidateQueries({ queryKey: phoneQueryKey });
      refetch();
      setShowAdd(false);
      setForm({ twilioPhoneNumber: "", phoneLabel: "Main Outreach Line", cnamDisplayName: "", isDefaultOutbound: true, inboundRouting: "ring_assigned_user" });
    },
    onError: (err: any) => toast({ title: "Failed to add phone", description: err.message, variant: "destructive" }),
  });

  return (
    <div className="max-w-2xl space-y-6">
      {/* Clinic phone numbers */}
      <Card>
        <CardHeader className="pb-3 pt-4 px-5 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Clinic Phone Numbers</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Twilio numbers used for outbound calls and SMS.
            </p>
          </div>
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <PlusCircle className="w-3.5 h-3.5 mr-2" />Add Number
          </Button>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          {isLoading ? (
            <div className="py-4 text-center text-sm text-muted-foreground">Loading…</div>
          ) : phones.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <Phone className="w-10 h-10 text-muted-foreground/30 mx-auto" />
              <div>
                <p className="text-sm font-medium text-muted-foreground">No phone numbers configured</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Add your Twilio phone numbers to enable calling and SMS.
                </p>
              </div>
              <Button size="sm" onClick={() => setShowAdd(true)}>
                <PlusCircle className="w-3.5 h-3.5 mr-2" />Add Your Twilio Number
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {phones.map((p: any) => (
                <div key={p.id} className="flex items-start justify-between p-3.5 border rounded-lg bg-muted/20">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Phone className="w-4 h-4 text-primary" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm font-mono">{p.twilioPhoneNumber}</span>
                        {p.isDefaultOutbound && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                            <Star className="w-2.5 h-2.5" />Default
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">{p.phoneLabel || "Main Outreach Line"}</div>
                      {p.cnamDisplayName && (
                        <div className="text-xs text-muted-foreground">Caller ID: {p.cnamDisplayName}</div>
                      )}
                      <div className="text-xs text-muted-foreground">Routing: {p.inboundRouting?.replace(/_/g, " ")}</div>
                      {p.clinicId && (
                        <div className="text-xs text-muted-foreground">Clinic ID: {p.clinicId}</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Webhook reference */}
      <Card>
        <CardHeader className="pb-3 pt-4 px-5">
          <CardTitle className="text-base">Twilio Webhook URLs</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure these in your Twilio Console for each phone number.
          </p>
        </CardHeader>
        <CardContent className="px-5 pb-5 space-y-3">
          <div>
            <p className="text-xs text-muted-foreground block mb-1">Voice (TwiML App — Voice Request URL)</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-muted px-3 py-2 rounded-md font-mono break-all">
                {window.location.origin}/api/voice/webhook
              </code>
              <Button variant="outline" size="sm" className="flex-shrink-0"
                onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/api/voice/webhook`); toast({ title: "Copied!" }); }}>
                Copy
              </Button>
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground block mb-1">SMS (Phone Number — Messaging Webhook URL)</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 text-xs bg-muted px-3 py-2 rounded-md font-mono break-all">
                {window.location.origin}/api/messaging/inbound
              </code>
              <Button variant="outline" size="sm" className="flex-shrink-0"
                onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/api/messaging/inbound`); toast({ title: "Copied!" }); }}>
                Copy
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground pt-1">Both should use <strong>HTTP POST</strong>.</p>
        </CardContent>
      </Card>

      {/* Add phone dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Twilio Phone Number</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <p className="text-xs text-muted-foreground mb-1">Twilio Phone Number <span className="text-red-500">*</span></p>
              <Input
                placeholder="+15551234567"
                value={form.twilioPhoneNumber}
                onChange={e => setForm(f => ({ ...f, twilioPhoneNumber: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground mt-1">E.164 format (e.g. +15551234567) or 10-digit number.</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Label</p>
              <Input
                placeholder="Main Outreach Line"
                value={form.phoneLabel}
                onChange={e => setForm(f => ({ ...f, phoneLabel: e.target.value }))}
              />
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Caller ID Name (CNAM)</p>
              <Input
                placeholder="LynkHealth Care"
                value={form.cnamDisplayName}
                onChange={e => setForm(f => ({ ...f, cnamDisplayName: e.target.value }))}
              />
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Inbound Routing</p>
              <Select value={form.inboundRouting} onValueChange={v => setForm(f => ({ ...f, inboundRouting: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ring_assigned_user">Ring Assigned User</SelectItem>
                  <SelectItem value="ring_all">Ring All</SelectItem>
                  <SelectItem value="voicemail">Voicemail Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <input type="checkbox" id="isDefaultAdmin" checked={form.isDefaultOutbound}
                onChange={e => setForm(f => ({ ...f, isDefaultOutbound: e.target.checked }))}
                className="rounded" />
              <label htmlFor="isDefaultAdmin" className="text-sm cursor-pointer">Set as default outbound number</label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button
              onClick={() => addPhone.mutate()}
              disabled={!form.twilioPhoneNumber.trim() || addPhone.isPending}
            >
              {addPhone.isPending ? "Adding…" : "Add Number"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Team Directory ───────────────────────────────────────────────────────────
const SECTION_META: Record<string, { label: string; color: string; badge: string }> = {
  admin:           { label: "Administrative Team",    color: "bg-violet-50 border-violet-200", badge: "bg-violet-100 text-violet-700" },
  care_team:       { label: "Care Team",              color: "bg-blue-50 border-blue-200",     badge: "bg-blue-100 text-blue-700" },
  outreach_intake: { label: "Outreach / Intake Team", color: "bg-emerald-50 border-emerald-200", badge: "bg-emerald-100 text-emerald-700" },
};
const SECTION_ORDER = ["admin", "care_team", "outreach_intake"];

type TeamContact = { id: number; name: string; email?: string | null; phone?: string | null; title?: string | null; section: string; sortOrder?: number | null; isActive?: boolean | null };
type ClinicContact = { id: number; clinicName: string; phone?: string | null; teamMembers?: string | null; sortOrder?: number | null };

function ContactCard({ contact, isSuperAdmin, onEdit, onDelete, accountStatus }: { contact: TeamContact; isSuperAdmin: boolean; onEdit: (c: TeamContact) => void; onDelete: (id: number) => void; accountStatus?: "active" | "inactive" | null }) {
  const meta = SECTION_META[contact.section] || SECTION_META.care_team;
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-3 flex gap-3 items-start hover:border-slate-300 transition-colors group">
      <div className="relative flex-shrink-0">
        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold ${meta.badge}`}>
          {contact.name.split(" ").slice(0, 2).map(w => w[0]).join("")}
        </div>
        {accountStatus === "active" && (
          <div title="Has active platform account" className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-green-500 border-2 border-white flex items-center justify-center">
            <Shield className="w-1.5 h-1.5 text-white" />
          </div>
        )}
        {accountStatus === "inactive" && (
          <div title="Platform account inactive" className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-slate-300 border-2 border-white flex items-center justify-center">
            <Shield className="w-1.5 h-1.5 text-white" />
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="font-medium text-sm text-slate-800 truncate">{contact.name}</div>
        {contact.title && <div className="text-[11px] text-slate-500 truncate">{contact.title}</div>}
        {contact.phone && (
          <a href={`tel:${contact.phone}`} className="text-[11px] text-blue-600 hover:underline flex items-center gap-1 mt-0.5">
            <Phone className="w-2.5 h-2.5" />{contact.phone}
          </a>
        )}
        {contact.email && (
          <a href={`mailto:${contact.email}`} className="text-[11px] text-slate-400 hover:text-slate-600 hover:underline truncate block mt-0.5">{contact.email}</a>
        )}
      </div>
      {isSuperAdmin && (
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
          <button onClick={() => onEdit(contact)} className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600"><Pencil className="w-3 h-3" /></button>
          <button onClick={() => onDelete(contact.id)} className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
        </div>
      )}
    </div>
  );
}

function TeamDirectory({ effectiveRole }: { effectiveRole: string }) {
  const isSuperAdmin = effectiveRole === "super_admin";
  const queryClient = useQueryClient();
  const [editingContact, setEditingContact] = useState<TeamContact | null>(null);
  const [editingClinic, setEditingClinic] = useState<ClinicContact | null>(null);
  const [showAddContact, setShowAddContact] = useState(false);
  const [showAddClinic, setShowAddClinic] = useState(false);
  const [newSection, setNewSection] = useState("care_team");

  const { data: teamData = [], isLoading: teamLoading } = useQuery<TeamContact[]>({
    queryKey: ["/api/admin/directory/team"],
    queryFn: async () => { const r = await adminFetch("/api/admin/directory/team"); return r.json(); },
  });

  const { data: clinicData = [], isLoading: clinicLoading } = useQuery<ClinicContact[]>({
    queryKey: ["/api/admin/directory/clinics"],
    queryFn: async () => { const r = await adminFetch("/api/admin/directory/clinics"); return r.json(); },
  });

  const { data: platformUsers = [] } = useQuery<{ id: number; email: string; name: string; status?: string }[]>({
    queryKey: ["/api/admin/users"],
    queryFn: async () => { const r = await adminFetch("/api/admin/users"); return r.json(); },
  });

  // Build email → account status lookup (case-insensitive)
  const accountStatusByEmail = new Map<string, "active" | "inactive">();
  for (const u of platformUsers) {
    if (u.email) {
      accountStatusByEmail.set(u.email.toLowerCase(), u.status === "inactive" ? "inactive" : "active");
    }
  }

  const deleteMember = useMutation({
    mutationFn: async (id: number) => { await adminFetch(`/api/admin/directory/team/${id}`, { method: "DELETE" }); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/directory/team"] }),
  });

  const deleteClinic = useMutation({
    mutationFn: async (id: number) => { await adminFetch(`/api/admin/directory/clinics/${id}`, { method: "DELETE" }); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/directory/clinics"] }),
  });

  const saveContact = useMutation({
    mutationFn: async (data: Partial<TeamContact> & { id?: number }) => {
      const { id, ...body } = data;
      const url = id ? `/api/admin/directory/team/${id}` : "/api/admin/directory/team";
      const method = id ? "PATCH" : "POST";
      const r = await adminFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return r.json();
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/admin/directory/team"] }); setEditingContact(null); setShowAddContact(false); },
  });

  const saveClinic = useMutation({
    mutationFn: async (data: Partial<ClinicContact> & { id?: number }) => {
      const { id, ...body } = data;
      const url = id ? `/api/admin/directory/clinics/${id}` : "/api/admin/directory/clinics";
      const method = id ? "PATCH" : "POST";
      const r = await adminFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return r.json();
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/admin/directory/clinics"] }); setEditingClinic(null); setShowAddClinic(false); },
  });

  const bySection = SECTION_ORDER.reduce<Record<string, TeamContact[]>>((acc, s) => {
    acc[s] = teamData.filter(c => c.section === s).sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
    return acc;
  }, {});

  const ContactFormDialog = ({ contact, onClose }: { contact: TeamContact | null; onClose: () => void }) => {
    const isNew = !contact?.id;
    const [form, setForm] = useState({ name: contact?.name || "", email: contact?.email || "", phone: contact?.phone || "", title: contact?.title || "", section: contact?.section || newSection });
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{isNew ? "Add Team Member" : "Edit Team Member"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Name *</label>
              <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Full name (e.g. Jane Doe, LPN)" className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Title</label>
              <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="Care Manager" className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Phone</label>
              <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="601-555-1234" className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Email</label>
              <Input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="name@lynkhealthcare.com" className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Team</label>
              <Select value={form.section} onValueChange={v => setForm(f => ({ ...f, section: v }))}>
                <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Administrative Team</SelectItem>
                  <SelectItem value="care_team">Care Team</SelectItem>
                  <SelectItem value="outreach_intake">Outreach / Intake Team</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={!form.name.trim() || saveContact.isPending} onClick={() => saveContact.mutate({ ...form, id: contact?.id })}>
              {saveContact.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : isNew ? "Add" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  const ClinicFormDialog = ({ clinic, onClose }: { clinic: ClinicContact | null; onClose: () => void }) => {
    const isNew = !clinic?.id;
    const [form, setForm] = useState({ clinicName: clinic?.clinicName || "", phone: clinic?.phone || "", teamMembers: clinic?.teamMembers || "" });
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{isNew ? "Add Clinic" : "Edit Clinic"}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Clinic Name *</label>
              <Input value={form.clinicName} onChange={e => setForm(f => ({ ...f, clinicName: e.target.value }))} placeholder="Clinic name" className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Phone Number</label>
              <Input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="601-555-1234" className="h-8 text-sm" />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600 mb-1 block">Care Team</label>
              <Input value={form.teamMembers} onChange={e => setForm(f => ({ ...f, teamMembers: e.target.value }))} placeholder="KCarey, AWalley" className="h-8 text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={!form.clinicName.trim() || saveClinic.isPending} onClick={() => saveClinic.mutate({ ...form, id: clinic?.id })}>
              {saveClinic.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : isNew ? "Add" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Legend */}
      {platformUsers.length > 0 && (
        <div className="flex items-center gap-4 text-[11px] text-slate-500 px-1">
          <span className="font-medium text-slate-600">Platform account:</span>
          <span className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-full bg-green-500 border-2 border-white inline-flex items-center justify-center flex-shrink-0">
              <Shield className="w-1.5 h-1.5 text-white" />
            </span>
            Active
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded-full bg-slate-300 border-2 border-white inline-flex items-center justify-center flex-shrink-0">
              <Shield className="w-1.5 h-1.5 text-white" />
            </span>
            Inactive
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-9 h-9 rounded-full bg-slate-100 inline-flex items-center justify-center flex-shrink-0 text-xs text-slate-400">—</span>
            No account
          </span>
        </div>
      )}
      {/* Staff sections */}
      {SECTION_ORDER.map(section => {
        const meta = SECTION_META[section];
        const members = bySection[section] || [];
        return (
          <Card key={section} className={`border ${meta.color}`}>
            <CardHeader className="pb-3 pt-4 px-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-slate-500" />
                  <CardTitle className="text-sm font-semibold text-slate-700">{meta.label}</CardTitle>
                  <Badge className={`text-[10px] ${meta.badge}`}>{members.length}</Badge>
                </div>
                {isSuperAdmin && (
                  <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-slate-500 hover:text-blue-600" onClick={() => { setNewSection(section); setShowAddContact(true); }}>
                    <PlusCircle className="w-3 h-3" /> Add
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {teamLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                  {[1,2,3].map(i => <div key={i} className="h-20 bg-white/60 rounded-lg animate-pulse border border-slate-100" />)}
                </div>
              ) : members.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No members yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                  {members.map(c => (
                    <ContactCard
                      key={c.id}
                      contact={c}
                      isSuperAdmin={isSuperAdmin}
                      onEdit={setEditingContact}
                      onDelete={id => { if (confirm(`Remove ${c.name} from the directory?`)) deleteMember.mutate(id); }}
                      accountStatus={c.email ? (accountStatusByEmail.get(c.email.toLowerCase()) ?? null) : null}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {/* Clinic contacts */}
      <Card className="border border-amber-200 bg-amber-50">
        <CardHeader className="pb-3 pt-4 px-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Hospital className="w-4 h-4 text-amber-600" />
              <CardTitle className="text-sm font-semibold text-slate-700">Clinic Phone Directory</CardTitle>
              <Badge className="text-[10px] bg-amber-100 text-amber-700">{clinicData.length}</Badge>
            </div>
            {isSuperAdmin && (
              <Button size="sm" variant="ghost" className="h-7 text-xs gap-1 text-slate-500 hover:text-blue-600" onClick={() => setShowAddClinic(true)}>
                <PlusCircle className="w-3 h-3" /> Add Clinic
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          {clinicLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {[1,2,3,4].map(i => <div key={i} className="h-16 bg-white/60 rounded-lg animate-pulse border border-amber-100" />)}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
              {clinicData.map(c => (
                <div key={c.id} className="bg-white rounded-lg border border-amber-100 p-3 flex gap-3 items-start hover:border-amber-200 transition-colors group">
                  <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                    <Hospital className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm text-slate-800 truncate">{c.clinicName}</div>
                    {c.phone && (
                      <a href={`tel:${c.phone}`} className="text-[11px] text-blue-600 hover:underline flex items-center gap-1 mt-0.5">
                        <Phone className="w-2.5 h-2.5" />{c.phone}
                      </a>
                    )}
                    {c.teamMembers && <div className="text-[11px] text-slate-400 mt-0.5 truncate">Team: {c.teamMembers}</div>}
                  </div>
                  {isSuperAdmin && (
                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <button onClick={() => setEditingClinic(c)} className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600"><Pencil className="w-3 h-3" /></button>
                      <button onClick={() => { if (confirm(`Remove ${c.clinicName}?`)) deleteClinic.mutate(c.id); }} className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      {(showAddContact || editingContact) && (
        <ContactFormDialog
          contact={editingContact ?? (showAddContact ? { id: 0, name: "", section: newSection } as TeamContact : null)}
          onClose={() => { setEditingContact(null); setShowAddContact(false); }}
        />
      )}
      {(showAddClinic || editingClinic) && (
        <ClinicFormDialog
          clinic={editingClinic ?? (showAddClinic ? { id: 0, clinicName: "" } as ClinicContact : null)}
          onClose={() => { setEditingClinic(null); setShowAddClinic(false); }}
        />
      )}
    </div>
  );
}

export default function AdminDashboard() {
  const [, setLocation] = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [snapshots, setSnapshots] = useState<ProgramSnapshot[]>([]);
  const [dynamicEnrollments, setDynamicEnrollments] = useState<DynEnrollment[]>([]);
  const [practices, setPractices] = useState<Practice[]>([]);
  const [inquiries, setInquiries] = useState<{
    contactInquiries: ContactInquiry[];
    nightInquiries: any[];
    woundReferrals: any[];
  }>({ contactInquiries: [], nightInquiries: [], woundReferrals: [] });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<{
    status: string;
    step: string;
    progress: number;
    details: string;
  } | null>(null);
  const [selectedPracticeId, setSelectedPracticeId] = useState<number | "all">("all");
  const [selectedDepartment, setSelectedDepartment] = useState<string | "all">("all");
  const [departmentsByPractice, setDepartmentsByPractice] = useState<Record<number, string[]>>({});
  const [practiceDetailId, setPracticeDetailId] = useState<number | null>(null);
  const [practiceStatusTab, setPracticeStatusTab] = useState<"active" | "inactive">("active");
  const [timeGapChartPatientId, setTimeGapChartPatientId] = useState<number | null>(null);
  const [showAddPractice, setShowAddPractice] = useState(false);
  const [lynkPracticeId, setLynkPracticeId] = useState<number | null>(null);
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return MONTHS[now.getMonth()];
  });
  const [currentYear, setCurrentYear] = useState(() => new Date().getFullYear());
  const [drilldownTarget, setDrilldownTarget] = useState<DrilldownTarget | null>(null);
  const [drilldownChartPatient, setDrilldownChartPatient] = useState<{ patientId: number; practiceId: number } | null>(null);
  const [popHealthPatientId, setPopHealthPatientId] = useState<number | null>(null);

  const user = getAdminUser();
  const isSuperAdmin = user?.role === "super_admin";
  const [viewAsRole, setViewAsRole] = useState<string>(user?.role || "admin");
  const effectiveRole = isSuperAdmin ? viewAsRole : (user?.role || "admin");
  const isViewingAs = isSuperAdmin && viewAsRole !== user?.role;

  useEffect(() => {
    if (!user) {
      setLocation("/admin/login");
      return;
    }
    if (user.role === "practice_admin" || user.role === "care_coordinator" || user.role === "enrollment_specialist") {
      setLocation("/clinical/dashboard");
      return;
    }
    loadDashboard();
  }, [currentMonth, currentYear]);

  useEffect(() => {
    if (!syncing) return;
    const interval = setInterval(async () => {
      try {
        const res = await adminFetch("/api/admin/tc/status");
        const data = await res.json();
        if (data.success) {
          setSyncStatus(data);
          if (data.status === "completed" || data.status === "error") {
            setSyncing(false);
            if (data.status === "completed") {
              loadDashboard();
            }
          }
        }
      } catch {}
    }, 2000);
    return () => clearInterval(interval);
  }, [syncing]);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [dashRes, inquiryRes] = await Promise.all([
        adminFetch(`/api/admin/dashboard?month=${currentMonth}&year=${currentYear}`),
        adminFetch("/api/admin/inquiries"),
      ]);
      const dashData = await dashRes.json();
      const inquiryData = await inquiryRes.json();
      if (dashData.success) {
        setSnapshots(dashData.snapshots);
        setDynamicEnrollments(dashData.dynamicEnrollments || []);
        setPractices(dashData.practices);
        setDepartmentsByPractice(dashData.departmentsByPractice || {});
        const lynk = (dashData.practices as Practice[]).find((p: Practice) => p.name.toLowerCase() === "lynk healthcare");
        if (lynk) setLynkPracticeId(lynk.id);
      }
      if (inquiryData.success) {
        setInquiries(inquiryData);
      }
    } catch (err) {
      console.error("Dashboard load error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncStatus({ status: "running", step: "Starting", progress: 0, details: "Initiating sync..." });
    try {
      await adminFetch("/api/admin/tc/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: currentMonth, year: currentYear }),
      });
    } catch (err) {
      setSyncing(false);
      setSyncStatus({ status: "error", step: "Error", progress: 0, details: "Failed to start sync" });
    }
  };

  const handleHistoricalSync = async () => {
    setSyncing(true);
    setSyncStatus({ status: "running", step: "Starting", progress: 0, details: "Initiating 24-month historical sync..." });
    try {
      await adminFetch("/api/admin/tc/sync-historical", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ months: 24 }),
      });
    } catch (err) {
      setSyncing(false);
      setSyncStatus({ status: "error", step: "Error", progress: 0, details: "Failed to start historical sync" });
    }
  };

  const handleRevenueSync = async () => {
    setSyncing(true);
    setSyncStatus({ status: "running", step: "Starting", progress: 0, details: "Initiating revenue sync..." });
    try {
      await adminFetch("/api/admin/tc/sync-revenue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: currentMonth, year: currentYear }),
      });
    } catch (err) {
      setSyncing(false);
      setSyncStatus({ status: "error", step: "Error", progress: 0, details: "Failed to start revenue sync" });
    }
  };

  const handleHistoricalRevenueSync = async () => {
    setSyncing(true);
    setSyncStatus({ status: "running", step: "Starting", progress: 0, details: "Initiating 24-month revenue sync..." });
    try {
      await adminFetch("/api/admin/tc/sync-revenue-historical", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ months: 24 }),
      });
    } catch (err) {
      setSyncing(false);
      setSyncStatus({ status: "error", step: "Error", progress: 0, details: "Failed to start historical revenue sync" });
    }
  };

  const [bulkSyncOpen, setBulkSyncOpen] = useState(false);
  const [bulkSyncPracticeId, setBulkSyncPracticeId] = useState<string>("all");
  const [bulkSyncStatus, setBulkSyncStatus] = useState<any>(null);
  const bulkSyncPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopBulkPoll = () => {
    if (bulkSyncPollRef.current) { clearInterval(bulkSyncPollRef.current); bulkSyncPollRef.current = null; }
  };

  const pollBulkStatus = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/tc/bulk-sync-status");
      const data = await res.json();
      setBulkSyncStatus(data);
      if (data.status !== "running") stopBulkPoll();
    } catch {}
  }, []);

  const handleBulkSync = async () => {
    const pid = bulkSyncPracticeId !== "all" ? parseInt(bulkSyncPracticeId) : undefined;
    try {
      const res = await adminFetch("/api/admin/tc/sync-bulk-patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ practiceId: pid }),
      });
      const data = await res.json();
      if (!res.ok) { setBulkSyncStatus({ status: "error", errors: [data.error || "Failed to start"] }); return; }
      await pollBulkStatus();
      stopBulkPoll();
      bulkSyncPollRef.current = setInterval(pollBulkStatus, 2500);
    } catch (err: any) {
      setBulkSyncStatus({ status: "error", errors: [err.message] });
    }
  };

  useEffect(() => { return () => stopBulkPoll(); }, []);

  const [resyncAffectedOpen, setResyncAffectedOpen] = useState(false);
  const [resyncAffectedStatus, setResyncAffectedStatus] = useState<any>(null);
  const resyncAffectedPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopResyncAffectedPoll = () => {
    if (resyncAffectedPollRef.current) { clearInterval(resyncAffectedPollRef.current); resyncAffectedPollRef.current = null; }
  };

  const pollResyncAffectedStatus = useCallback(async () => {
    try {
      const res = await adminFetch("/api/admin/tc/resync-affected-status");
      const data = await res.json();
      setResyncAffectedStatus(data);
      if (data.status !== "running") stopResyncAffectedPoll();
    } catch {}
  }, []);

  const handleResyncAffected = async () => {
    try {
      const res = await adminFetch("/api/admin/tc/resync-affected", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lookbackHours: 6 }),
      });
      const data = await res.json();
      if (!res.ok) { setResyncAffectedStatus({ status: "error", errors: [data.error || "Failed to start"] }); return; }
      await pollResyncAffectedStatus();
      stopResyncAffectedPoll();
      resyncAffectedPollRef.current = setInterval(pollResyncAffectedStatus, 2500);
    } catch (err: any) {
      setResyncAffectedStatus({ status: "error", errors: [(err as any).message] });
    }
  };

  useEffect(() => { return () => stopResyncAffectedPoll(); }, []);

  function AuditTrailViewer() {
    const [actionFilter, setActionFilter] = useState("all");
    const [auditPage, setAuditPage] = useState(0);
    const pageSize = 50;

    const { data: auditData, isLoading: auditLoading } = useQuery<{ success: boolean; logs: any[] }>({
      queryKey: ["/api/admin/audit-logs", actionFilter, auditPage],
      queryFn: async () => {
        const params = new URLSearchParams({ limit: String(pageSize), offset: String(auditPage * pageSize) });
        if (actionFilter !== "all") params.set("action", actionFilter);
        const res = await adminFetch(`/api/admin/audit-logs?${params}`);
        return res.json();
      },
    });

    const logs = auditData?.logs || [];

    const actionCategories = [
      { value: "all", label: "All Events" },
      { value: "LOGIN_SUCCESS", label: "Login Success" },
      { value: "LOGIN_FAILURE", label: "Login Failure" },
      { value: "LOGOUT", label: "Logout" },
      { value: "PHI_CREATE", label: "PHI Create" },
      { value: "PHI_READ", label: "PHI Read" },
      { value: "PHI_UPDATE", label: "PHI Update" },
      { value: "PHI_DELETE", label: "PHI Delete" },
      { value: "ADMIN_USER_CREATED", label: "User Created" },
      { value: "ADMIN_ROLE_CHANGED", label: "Role Changed" },
      { value: "PASSWORD_CHANGED", label: "Password Changed" },
      { value: "PERMISSION_DENIED", label: "Permission Denied" },
      { value: "TC_SYNC_STARTED", label: "TC Sync Started" },
      { value: "TC_SYNC_COMPLETED", label: "TC Sync Completed" },
    ];

    const getActionBadge = (action: string) => {
      if (action.includes("FAILURE") || action.includes("DENIED") || action.includes("LOCKED") || action.includes("ERROR")) {
        return <Badge className="bg-red-100 text-red-700 text-[10px]">{action}</Badge>;
      }
      if (action.includes("PHI")) {
        return <Badge className="bg-amber-100 text-amber-700 text-[10px]">{action}</Badge>;
      }
      if (action.includes("LOGIN") || action.includes("SESSION") || action.includes("LOGOUT")) {
        return <Badge className="bg-blue-100 text-blue-700 text-[10px]">{action}</Badge>;
      }
      if (action.includes("SYNC") || action.includes("ADMIN")) {
        return <Badge className="bg-purple-100 text-purple-700 text-[10px]">{action}</Badge>;
      }
      return <Badge variant="outline" className="text-[10px]">{action}</Badge>;
    };

    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-600" /> HIPAA Audit Trail
              </CardTitle>
              <p className="text-xs text-slate-500 mt-1">Immutable log of all system events, PHI access, and user actions</p>
            </div>
            <Badge variant="outline" className="text-xs">Read-Only</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3 mb-4">
            <select
              className="text-sm border rounded-md px-3 py-1.5 bg-white"
              value={actionFilter}
              onChange={(e) => { setActionFilter(e.target.value); setAuditPage(0); }}
            >
              {actionCategories.map(c => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>

          {auditLoading ? (
            <div className="text-center py-8 text-slate-500">Loading audit logs...</div>
          ) : logs.length === 0 ? (
            <div className="text-center py-8 text-slate-400">No audit entries found.</div>
          ) : (
            <div className="border rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Timestamp</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Signed By</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Action</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Resource</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">Outcome</th>
                    <th className="text-left px-3 py-2 font-medium text-slate-600">IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log: any, idx: number) => (
                    <tr key={log.id || idx} className="border-b last:border-0 hover:bg-slate-50">
                      <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">
                        {log.timestamp ? new Date(log.timestamp).toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-medium text-slate-700">{log.userEmail || "System"}</div>
                        {log.userRole && <div className="text-[10px] text-slate-400">{log.userRole}</div>}
                      </td>
                      <td className="px-3 py-2">{getActionBadge(log.action)}</td>
                      <td className="px-3 py-2">
                        <span className="text-xs text-slate-600">{log.resourceType}</span>
                        {log.resourceId && <span className="text-[10px] text-slate-400 ml-1">#{log.resourceId}</span>}
                      </td>
                      <td className="px-3 py-2">
                        <Badge className={`text-[10px] ${
                          log.outcome === "success" ? "bg-green-100 text-green-700" :
                          log.outcome === "failure" ? "bg-red-100 text-red-700" :
                          "bg-slate-100 text-slate-600"
                        }`}>{log.outcome || "—"}</Badge>
                      </td>
                      <td className="px-3 py-2 text-[10px] text-slate-400 font-mono">{log.ipAddress || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-slate-500">
              Showing {logs.length} entries (page {auditPage + 1})
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={auditPage === 0} onClick={() => setAuditPage(p => p - 1)}>
                <ChevronLeft className="w-3 h-3 mr-1" /> Prev
              </Button>
              <Button variant="outline" size="sm" disabled={logs.length < pageSize} onClick={() => setAuditPage(p => p + 1)}>
                Next <ChevronRight className="w-3 h-3 ml-1" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const handleLogout = async () => {
    try {
      await adminFetch("/api/admin/logout", { method: "POST" });
    } catch {}
    clearAdminAuth();
    setLocation("/admin/login");
  };

  const navigateMonth = (direction: number) => {
    const idx = MONTHS.indexOf(currentMonth);
    let newIdx = idx + direction;
    let newYear = currentYear;
    if (newIdx < 0) { newIdx = 11; newYear--; }
    if (newIdx > 11) { newIdx = 0; newYear++; }
    setCurrentMonth(MONTHS[newIdx]);
    setCurrentYear(newYear);
  };

  const ADMIN_ROLE_LABELS: Record<string, string> = {
    super_admin: "Super Admin",
    admin: "Admin",
    care_coordinator: "Care Coordinator",
    enrollment_specialist: "Enrollment Specialist",
    billing_specialist: "Billing Specialist",
  };

  const allSidebarItems = [
    { id: "dashboard",     label: "Dashboard",        icon: LayoutDashboard, roles: ["super_admin", "admin", "care_coordinator", "enrollment_specialist", "billing_specialist"] },
    { id: "calendar",      label: "Calendar",          icon: CalendarDays,    roles: ["super_admin", "admin", "care_coordinator", "enrollment_specialist"] },
    { id: "calls",         label: "Call Recordings",   icon: Mic,             roles: ["super_admin", "admin"] },
    { id: "time-tracking", label: "Time Tracking",     icon: Clock,           roles: ["super_admin", "admin", "care_coordinator"] },
    { id: "time-gaps",     label: "Time Gap Worklist", icon: Timer,           roles: ["super_admin", "admin", "care_coordinator"] },
    { id: "finance",       label: "Finance",           icon: DollarSign,      roles: ["super_admin", "billing_specialist"] },
    { id: "analytics",     label: "Analytics",         icon: BarChart3,       roles: ["super_admin", "admin", "billing_specialist"] },
    { id: "inquiries",     label: "Inquiries",         icon: Mail,            roles: ["super_admin", "admin", "enrollment_specialist"] },
    { id: "practices",     label: "Practices",         icon: Building2,       roles: ["super_admin", "admin", "care_coordinator", "enrollment_specialist", "billing_specialist"] },
    { id: "staffing",      label: "Staffing",          icon: Users,           roles: ["super_admin", "admin", "billing_specialist"] },
    { id: "population-health", label: "Population Health", icon: Globe,       roles: ["super_admin", "admin", "care_coordinator"] },
    { id: "flags",         label: "Patient Flags",     icon: Flag,            roles: ["super_admin", "admin"] },
    { id: "users",           label: "User Mgmt",       icon: UserCog,         roles: ["super_admin"] },
    { id: "audit",           label: "Audit Trail",     icon: Shield,          roles: ["super_admin"] },
    { id: "admin-reports",   label: "Admin Reports",   icon: ShieldAlert,     roles: ["super_admin", "admin"] },
    { id: "directory",       label: "Team Directory",  icon: BookUser,        roles: ["super_admin", "admin", "care_coordinator", "enrollment_specialist", "billing_specialist"] },
    { id: "sync",            label: "Data Sync",        icon: RefreshCw,       roles: ["super_admin"] },
  ];

  const sidebarItems = allSidebarItems.filter(item =>
    item.roles.includes(effectiveRole)
  );

  const totalInquiries =
    inquiries.contactInquiries.length +
    inquiries.nightInquiries.length +
    inquiries.woundReferrals.length;

  if (!user) return null;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileSidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setMobileSidebarOpen(false)} />
      )}

      <aside className={`portal-sidebar fixed lg:sticky top-0 left-0 h-screen bg-slate-50/50 dark:bg-[#030b18] backdrop-blur-2xl z-50 transition-all duration-300 flex flex-col
        ${mobileSidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        ${sidebarOpen ? "w-64" : "w-16"}`}>
        <div className="h-16 px-4 flex items-center justify-between">
          {sidebarOpen && <img src={lynkHealthLogo} alt="Lynk Health" className="h-11 w-auto dark:brightness-0 dark:invert" />}
          <Button variant="ghost" size="sm" className="text-slate-600 hover:bg-slate-100 hidden lg:flex"
                  onClick={() => setSidebarOpen(!sidebarOpen)}>
            <Menu className="w-5 h-5" />
          </Button>
          <Button variant="ghost" size="sm" className="text-slate-600 hover:bg-slate-100 lg:hidden"
                  onClick={() => setMobileSidebarOpen(false)}>
            <X className="w-5 h-5" />
          </Button>
        </div>
        {isSuperAdmin && sidebarOpen && (
          <div className="px-3 py-2.5">
            <p className="text-[10px] text-slate-400 uppercase tracking-wide font-semibold mb-1.5 flex items-center gap-1">
              <Eye className="w-3 h-3" /> View As
            </p>
            <Select value={viewAsRole} onValueChange={setViewAsRole}>
              <SelectTrigger className="h-7 text-xs border-slate-200 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(ADMIN_ROLE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isViewingAs && (
              <p className="text-[10px] text-amber-600 mt-1.5 font-medium flex items-center gap-1">
                <Eye className="w-3 h-3" />
                Previewing as {ADMIN_ROLE_LABELS[viewAsRole]}
              </p>
            )}
          </div>
        )}

        <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
          {sidebarItems.map((item) => (
            <button
              key={item.id}
              onClick={() => { setActiveTab(item.id); setMobileSidebarOpen(false); }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-200 ${
                activeTab === item.id
                  ? "nav-active"
                  : "text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-300 hover:translate-x-1"
              }`}
            >
              <span className="flex items-center justify-center w-5 h-5 flex-shrink-0">
                <item.icon className="w-5 h-5" style={activeTab === item.id ? { strokeWidth: 2.5 } : {}} />
              </span>
              {sidebarOpen && <span>{item.label}</span>}
            </button>
          ))}
          <div className="mt-3 pt-3 space-y-1">
            <Link href="/admin/reports">
              <div className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-200 text-amber-600 hover:text-amber-700 hover:translate-x-1 cursor-pointer">
                <BarChart3 className="w-5 h-5 flex-shrink-0" />
                {sidebarOpen && <span>Client Reports</span>}
              </div>
            </Link>
            <Link href="/clinical/dashboard">
              <div className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-200 text-cyan-600 hover:text-cyan-700 hover:translate-x-1 cursor-pointer">
                <HeartPulse className="w-5 h-5 flex-shrink-0" />
                {sidebarOpen && <span>Clinical Platform</span>}
              </div>
            </Link>
          </div>
        </nav>
        <div className="p-4">
          <Button size="sm" className="w-full rounded-full bg-gradient-to-r from-blue-600 to-blue-500 text-white hover:from-blue-700 hover:to-blue-600 justify-start gap-2"
                  onClick={handleLogout}>
            <LogOut className="w-4 h-4" />
            {sidebarOpen && "Sign Out"}
          </Button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="portal-header bg-white/80 dark:bg-[#0a1428]/95 backdrop-blur-xl px-4 lg:px-6 h-16 flex items-center sticky top-0 z-30 shadow-sm dark:shadow-none relative after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-slate-100/50 dark:after:bg-white/[0.06]">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" className="lg:hidden" onClick={() => setMobileSidebarOpen(true)}>
              <Menu className="w-5 h-5" />
            </Button>
            <h1 className="text-lg font-headline font-bold text-slate-800">
              {activeTab === "dashboard" && "Clinic Dashboard"}
              {activeTab === "calendar" && "Calendar"}
              {activeTab === "calls" && "Ambient AI"}
              {activeTab === "time-tracking" && "Time Tracking"}
              {activeTab === "time-gaps" && "Time Gap Worklist"}
              {activeTab === "finance" && "Finance"}
              {activeTab === "analytics" && "Analytics & Trends"}
              {activeTab === "inquiries" && "Contact Inquiries"}
              {activeTab === "practices" && (practiceDetailId !== null ? (practices.find(p => p.id === practiceDetailId)?.name || "Practice") : "Partner Practices")}
              {activeTab === "staffing" && "Staffing & FTE Report"}
              {activeTab === "population-health" && "Population Health Panel"}
              {activeTab === "flags" && "Patient Flags"}
              {activeTab === "users" && "User Management"}
              {activeTab === "audit" && "Audit Trail"}
              {activeTab === "admin-reports" && "Admin Reports"}
              {activeTab === "directory" && "Team Directory"}
              {activeTab === "sync" && "Data Sync"}
            </h1>
          </div>
          <div className="ml-auto flex items-center gap-2 flex-wrap">
            {activeTab === "dashboard" && (<>
              <select
                value={selectedPracticeId === "all" ? "all" : selectedDepartment !== "all" ? `dept:${selectedDepartment}` : String(selectedPracticeId)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "all") {
                    setSelectedPracticeId("all");
                    setSelectedDepartment("all");
                  } else if (val.startsWith("dept:")) {
                    setSelectedPracticeId(lynkPracticeId!);
                    setSelectedDepartment(val.slice(5));
                  } else {
                    setSelectedPracticeId(Number(val));
                    setSelectedDepartment("all");
                  }
                }}
                className="text-xs border border-slate-200 rounded-md px-2 py-1.5 bg-white text-slate-700"
              >
                <option value="all">All Practices</option>
                {(() => {
                  const lynkDepts = (lynkPracticeId && departmentsByPractice[lynkPracticeId]) ? departmentsByPractice[lynkPracticeId] : [];
                  const regularPractices = practices.filter(p => p.id !== lynkPracticeId && p.status === "active").map(p => ({ type: "practice" as const, id: p.id, name: p.name }));
                  const deptEntries = lynkDepts.map(d => ({ type: "dept" as const, id: d, name: d }));
                  const allEntries = [...regularPractices, ...deptEntries].sort((a, b) => a.name.localeCompare(b.name));
                  return allEntries.map(entry => (
                    <option key={entry.type === "dept" ? `dept:${entry.id}` : entry.id} value={entry.type === "dept" ? `dept:${entry.id}` : entry.id}>{entry.name}</option>
                  ));
                })()}
              </select>
              <div className="w-px h-5 bg-slate-200 mx-1" />
              <Button variant="ghost" size="sm" onClick={() => navigateMonth(-1)}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <span className="text-sm font-medium min-w-[120px] text-center">
                {MONTH_NAMES[currentMonth]} {currentYear}
              </span>
              <Button variant="ghost" size="sm" onClick={() => navigateMonth(1)}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </>)}
            <ProfileDropdown
              user={user || {}}
              roleLabel={ADMIN_ROLE_LABELS[user?.role as string] || user?.role || ""}
              onSignOut={handleLogout}
            />
          </div>
        </header>

        {isViewingAs && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center gap-2 text-xs text-amber-700 font-medium">
            <Eye className="w-3.5 h-3.5" />
            You are previewing the admin platform as <strong className="ml-1">{ADMIN_ROLE_LABELS[viewAsRole]}</strong>. Navigation reflects that role's access. Your actual super admin permissions remain active for all data.
          </div>
        )}

        <div className="p-4 lg:p-6">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" />
            </div>
          ) : (
            <>
              {activeTab === "dashboard" && (
                <div className="space-y-4">
                  {false && (
                    <Card className="border-violet-200 bg-violet-50/50">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <Users className="w-4 h-4 text-violet-600" />
                            <span className="text-sm font-semibold text-violet-800">Bulk Patient Sync</span>
                            <span className="text-xs text-violet-500">— syncs full clinical data for all matched patients from ThoroughCare</span>
                          </div>
                          <Button variant="ghost" size="sm" className="text-xs h-6 px-2" onClick={() => setBulkSyncOpen(false)}>✕</Button>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                          <div className="flex items-center gap-2">
                            <label className="text-xs font-medium text-slate-600">Practice:</label>
                            <select
                              className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                              value={bulkSyncPracticeId}
                              onChange={(e) => setBulkSyncPracticeId(e.target.value)}
                              disabled={bulkSyncStatus?.status === "running"}
                            >
                              <option value="all">All Practices</option>
                              {practices.filter(p => p.status === "active").map(p => (
                                <option key={p.id} value={String(p.id)}>{p.name}</option>
                              ))}
                            </select>
                          </div>
                          <Button
                            size="sm"
                            className="text-xs bg-violet-600 hover:bg-violet-700 text-white"
                            onClick={handleBulkSync}
                            disabled={bulkSyncStatus?.status === "running"}
                          >
                            {bulkSyncStatus?.status === "running" ? (
                              <><Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />Syncing...</>
                            ) : (
                              <><RefreshCw className="w-3.5 h-3.5 mr-1.5" />Start Bulk Sync</>
                            )}
                          </Button>
                          {bulkSyncStatus?.status === "running" && (
                            <span className="text-xs text-violet-600">
                              {bulkSyncStatus.completed} / {bulkSyncStatus.total} patients synced
                            </span>
                          )}
                        </div>
                        {bulkSyncStatus && bulkSyncStatus.status === "running" && (
                          <div className="mt-3">
                            <div className="w-full bg-violet-100 rounded-full h-2">
                              <div
                                className="bg-violet-600 h-2 rounded-full transition-all duration-500"
                                style={{ width: `${bulkSyncStatus.total > 0 ? Math.round((bulkSyncStatus.completed / bulkSyncStatus.total) * 100) : 0}%` }}
                              />
                            </div>
                            <p className="text-xs text-violet-500 mt-1">
                              {Math.round((bulkSyncStatus.completed / Math.max(bulkSyncStatus.total, 1)) * 100)}% complete · {bulkSyncStatus.failed} failed
                            </p>
                          </div>
                        )}
                        {bulkSyncStatus?.status === "completed" && (
                          <div className="mt-3 flex items-center gap-2 text-xs text-green-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Completed — {bulkSyncStatus.completed} patients synced, {bulkSyncStatus.failed} failed.
                            {bulkSyncStatus.errors?.length > 0 && (
                              <span className="text-red-600 ml-1">({bulkSyncStatus.errors.length} errors)</span>
                            )}
                          </div>
                        )}
                        {bulkSyncStatus?.status === "error" && (
                          <p className="mt-2 text-xs text-red-600">{bulkSyncStatus.errors?.[0] || "An error occurred"}</p>
                        )}
                        <p className="text-xs text-slate-400 mt-3">
                          Note: This runs in the background. Each patient is synced sequentially to respect ThoroughCare's rate limits. Large syncs may take several hours.
                        </p>
                      </CardContent>
                    </Card>
                  )}
                  {false && (
                    <Card className="border-amber-200 bg-amber-50/50">
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <RefreshCw className="w-4 h-4 text-amber-600" />
                            <span className="text-sm font-semibold text-amber-800">Re-sync Affected Patients</span>
                            <span className="text-xs text-amber-500">— fixes patients synced before the full-pagination fix was deployed</span>
                          </div>
                          <Button variant="ghost" size="sm" className="text-xs h-6 px-2" onClick={() => setResyncAffectedOpen(false)}>✕</Button>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap">
                          <Button
                            size="sm"
                            className="text-xs bg-amber-600 hover:bg-amber-700 text-white"
                            onClick={handleResyncAffected}
                            disabled={resyncAffectedStatus?.status === "running"}
                          >
                            {resyncAffectedStatus?.status === "running" ? (
                              <><Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />Re-syncing...</>
                            ) : (
                              <><RefreshCw className="w-3.5 h-3.5 mr-1.5" />Start Re-sync</>
                            )}
                          </Button>
                          {resyncAffectedStatus?.status === "running" && (
                            <span className="text-xs text-amber-600">
                              {resyncAffectedStatus.completed} / {resyncAffectedStatus.total} patients re-synced
                            </span>
                          )}
                        </div>
                        {resyncAffectedStatus?.status === "running" && (
                          <div className="mt-3">
                            <div className="w-full bg-amber-100 rounded-full h-2">
                              <div
                                className="bg-amber-500 h-2 rounded-full transition-all duration-500"
                                style={{ width: `${resyncAffectedStatus.total > 0 ? Math.round((resyncAffectedStatus.completed / resyncAffectedStatus.total) * 100) : 0}%` }}
                              />
                            </div>
                            <p className="text-xs text-amber-600 mt-1">
                              {Math.round((resyncAffectedStatus.completed / Math.max(resyncAffectedStatus.total, 1)) * 100)}% complete · {resyncAffectedStatus.failed} failed
                            </p>
                          </div>
                        )}
                        {resyncAffectedStatus?.status === "completed" && (
                          <div className="mt-3 flex items-center gap-2 text-xs text-green-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Completed — {resyncAffectedStatus.completed} patients re-synced, {resyncAffectedStatus.failed} failed.
                            {resyncAffectedStatus.errors?.length > 0 && (
                              <span className="text-red-600 ml-1">({resyncAffectedStatus.errors.length} errors)</span>
                            )}
                          </div>
                        )}
                        {resyncAffectedStatus?.status === "error" && (
                          <p className="mt-2 text-xs text-red-600">{resyncAffectedStatus.errors?.[0] || "An error occurred"}</p>
                        )}
                        <p className="text-xs text-slate-400 mt-3">
                          Automatically detects patients synced in the last 6 hours and re-syncs them using the corrected full-pagination fetch. Each patient takes ~10–15 seconds.
                        </p>
                      </CardContent>
                    </Card>
                  )}
                  {(() => {
                    let filtered: ProgramSnapshot[];
                    const activePracticeIds = new Set(practices.filter(p => p.status === "active").map(p => p.id));
                    if (selectedPracticeId === "all") {
                      filtered = snapshots.filter((s) => {
                        if (!activePracticeIds.has(s.practiceId)) return false;
                        if (s.practiceId === lynkPracticeId) return !!s.department;
                        return !s.department;
                      });
                    } else if (selectedDepartment === "all") {
                      filtered = snapshots.filter((s) => s.practiceId === selectedPracticeId && !s.department);
                    } else {
                      filtered = snapshots.filter((s) => s.practiceId === selectedPracticeId && s.department === selectedDepartment);
                    }

                    const filteredPracticeIds: Set<number> = selectedPracticeId === "all"
                      ? activePracticeIds
                      : new Set([selectedPracticeId as number]);

                    const dynCount = (programType: string) =>
                      dynamicEnrollments
                        .filter(d => d.programType === programType && filteredPracticeIds.has(d.practiceId))
                        .reduce((s, d) => s + (d.enrolled || 0), 0);

                    const selectedName = selectedPracticeId === "all"
                      ? "All Practices"
                      : selectedDepartment !== "all" ? selectedDepartment
                      : practices.find((p) => p.id === selectedPracticeId)?.name || "";

                    const practiceIdsStr = selectedPracticeId === "all"
                      ? "all"
                      : Array.from(filteredPracticeIds).join(",");

                    const openDrilldown = (programType: string, programLabel: string, metric: string, metricLabel: string) => {
                      setDrilldownTarget({ programType, programLabel, metric, metricLabel, month: currentMonth, year: currentYear, practiceIds: practiceIdsStr });
                    };

                    return (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                          <Card className="ghost-border ambient-shadow">
                            <CardContent className="p-4 text-center">
                              <p className="text-2xl font-bold text-blue-600">
                                {selectedPracticeId === "all"
                                  ? practices.filter(p => p.id !== lynkPracticeId && p.status === "active").length + (lynkPracticeId && departmentsByPractice[lynkPracticeId] ? departmentsByPractice[lynkPracticeId].length : 0)
                                  : selectedDepartment !== "all" ? selectedDepartment
                                  : selectedName}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">
                                {selectedPracticeId === "all" ? "Partner Practices" : "Practice"}
                              </p>
                            </CardContent>
                          </Card>
                          <Card className="ghost-border ambient-shadow cursor-pointer hover:shadow-md transition-shadow" onClick={() => openDrilldown("CCM", "Chronic Care Management", "enrolled", "Patients Enrolled")}>
                            <CardContent className="p-4 text-center">
                              <p className="text-2xl font-bold text-green-600 hover:underline">
                                {dynCount("CCM").toLocaleString()}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">CCM Enrolled</p>
                            </CardContent>
                          </Card>
                          <Card className="ghost-border ambient-shadow cursor-pointer hover:shadow-md transition-shadow" onClick={() => openDrilldown("BHI", "Behavioral Health Integration", "enrolled", "Patients Enrolled")}>
                            <CardContent className="p-4 text-center">
                              <p className="text-2xl font-bold text-purple-600 hover:underline">
                                {dynCount("BHI").toLocaleString()}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">BHI Enrolled</p>
                            </CardContent>
                          </Card>
                          <Card className="ghost-border ambient-shadow cursor-pointer hover:shadow-md transition-shadow" onClick={() => openDrilldown("RPM", "Remote Patient Monitoring", "enrolled", "Patients Enrolled")}>
                            <CardContent className="p-4 text-center">
                              <p className="text-2xl font-bold text-teal-600 hover:underline">
                                {dynCount("RPM").toLocaleString()}
                              </p>
                              <p className="text-xs text-slate-500 mt-1">RPM Enrolled</p>
                            </CardContent>
                          </Card>
                        </div>

                        <ProgramCard title="Chronic Care Management" icon={Heart} programType="CCM" snapshots={filtered} color="text-red-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("CCM", "Chronic Care Management", metric, label)} />
                        <ProgramCard title="Principal Care Management" icon={ClipboardCheck} programType="PCM" snapshots={filtered} color="text-blue-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("PCM", "Principal Care Management", metric, label)} />
                        <ProgramCard title="Behavioral Health Integration" icon={Brain} programType="BHI" snapshots={filtered} color="text-purple-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("BHI", "Behavioral Health Integration", metric, label)} />
                        <ProgramCard title="Remote Patient Monitoring" icon={Monitor} programType="RPM" snapshots={filtered} color="text-teal-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("RPM", "Remote Patient Monitoring", metric, label)} />
                        <ProgramCard title="Remote Therapeutic Monitoring" icon={Activity} programType="RTM" snapshots={filtered} color="text-orange-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("RTM", "Remote Therapeutic Monitoring", metric, label)} />
                        <ProgramCard title="Advanced Primary Care Mgmt" icon={Shield} programType="APCM" snapshots={filtered} color="text-indigo-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("APCM", "Advanced Primary Care Mgmt", metric, label)} />
                        <ProgramCard title="Complex Chronic Care Mgmt" icon={Stethoscope} programType="CCCM" snapshots={filtered} color="text-rose-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("CCCM", "Complex Chronic Care Mgmt", metric, label)} />
                        <ProgramCard title="Chronic Care Optimization" icon={Zap} programType="CCO" snapshots={filtered} color="text-amber-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} onDrilldown={(metric, label) => openDrilldown("CCO", "Chronic Care Optimization", metric, label)} />
                        <ProgramCard title="Annual Wellness Visit" icon={FileText} programType="AWV" snapshots={filtered} color="text-green-500" dynamicEnrollments={dynamicEnrollments} filteredPracticeIds={filteredPracticeIds} />
                      </>
                    );
                  })()}
                </div>
              )}

              {activeTab === "inquiries" && (
                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Contact Form Submissions ({inquiries.contactInquiries.length})</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {inquiries.contactInquiries.length === 0 ? (
                        <p className="text-sm text-slate-500">No contact inquiries yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b">
                                <th className="text-left py-2 px-3 font-medium">Name</th>
                                <th className="text-left py-2 px-3 font-medium">Email</th>
                                <th className="text-left py-2 px-3 font-medium">Phone</th>
                                <th className="text-left py-2 px-3 font-medium">Type</th>
                                <th className="text-left py-2 px-3 font-medium">Date</th>
                              </tr>
                            </thead>
                            <tbody>
                              {inquiries.contactInquiries.map((inq: any) => (
                                <tr key={inq.id} className="border-b hover:bg-slate-50">
                                  <td className="py-2 px-3">{inq.firstName} {inq.lastName}</td>
                                  <td className="py-2 px-3">{inq.email}</td>
                                  <td className="py-2 px-3">{inq.phone || "—"}</td>
                                  <td className="py-2 px-3">{inq.organizationType}</td>
                                  <td className="py-2 px-3">{new Date(inq.createdAt).toLocaleDateString()}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Night Coverage Inquiries ({inquiries.nightInquiries.length})</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {inquiries.nightInquiries.length === 0 ? (
                        <p className="text-sm text-slate-500">No night coverage inquiries yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b">
                                <th className="text-left py-2 px-3 font-medium">Organization</th>
                                <th className="text-left py-2 px-3 font-medium">Contact</th>
                                <th className="text-left py-2 px-3 font-medium">Email</th>
                                <th className="text-left py-2 px-3 font-medium">Setting</th>
                                <th className="text-left py-2 px-3 font-medium">Date</th>
                              </tr>
                            </thead>
                            <tbody>
                              {inquiries.nightInquiries.map((inq: any) => (
                                <tr key={inq.id} className="border-b hover:bg-slate-50">
                                  <td className="py-2 px-3">{inq.organizationName}</td>
                                  <td className="py-2 px-3">{inq.contactName}</td>
                                  <td className="py-2 px-3">{inq.email}</td>
                                  <td className="py-2 px-3">{inq.careSetting}</td>
                                  <td className="py-2 px-3">{new Date(inq.createdAt).toLocaleDateString()}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Wound Care Referrals ({inquiries.woundReferrals.length})</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {inquiries.woundReferrals.length === 0 ? (
                        <p className="text-sm text-slate-500">No wound care referrals yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b">
                                <th className="text-left py-2 px-3 font-medium">Provider</th>
                                <th className="text-left py-2 px-3 font-medium">Patient</th>
                                <th className="text-left py-2 px-3 font-medium">Diagnosis</th>
                                <th className="text-left py-2 px-3 font-medium">Urgency</th>
                                <th className="text-left py-2 px-3 font-medium">Date</th>
                              </tr>
                            </thead>
                            <tbody>
                              {inquiries.woundReferrals.map((ref: any) => (
                                <tr key={ref.id} className="border-b hover:bg-slate-50">
                                  <td className="py-2 px-3">{ref.providerName}</td>
                                  <td className="py-2 px-3">{ref.patientName}</td>
                                  <td className="py-2 px-3">{ref.diagnosisWoundType}</td>
                                  <td className="py-2 px-3">
                                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                      ref.urgency === "urgent" ? "bg-red-100 text-red-700" :
                                      ref.urgency === "routine" ? "bg-green-100 text-green-700" :
                                      "bg-yellow-100 text-yellow-700"
                                    }`}>{ref.urgency}</span>
                                  </td>
                                  <td className="py-2 px-3">{new Date(ref.createdAt).toLocaleDateString()}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              )}

              {activeTab === "calls" && (
                <CallsPage practices={practices.map((p) => ({ id: p.id, name: p.name }))} />
              )}

              {activeTab === "time-tracking" && (
                <TimeTrackingPage practices={practices.map((p) => ({ id: p.id, name: p.name }))} />
              )}

              {activeTab === "time-gaps" && (
                timeGapChartPatientId !== null ? (
                  <VoiceProvider>
                    <ClinicalPatientChart
                      patientId={timeGapChartPatientId}
                      onBack={() => setTimeGapChartPatientId(null)}
                      canEditOverride={true}
                    />
                    <VoicePanel />
                  </VoiceProvider>
                ) : (
                  <TimeGapsPage
                    practices={practices.map((p) => ({ id: p.id, name: p.name }))}
                    onNavigateToPatient={(patientId) => setTimeGapChartPatientId(patientId)}
                    effectiveRole={effectiveRole}
                  />
                )
              )}

              {activeTab === "finance" && (
                <FinancePage practices={practices} currentMonth={currentMonth} currentYear={currentYear} lynkPracticeId={lynkPracticeId} departmentsByPractice={departmentsByPractice} selectedPractice={selectedPracticeId === "all" ? "all" : String(selectedPracticeId)} selectedDepartment={selectedDepartment} />
              )}

              {activeTab === "analytics" && <AnalyticsTab selectedMonth={currentMonth} currentYear={currentYear} selectedPractice={selectedPracticeId === "all" ? "all" : String(selectedPracticeId)} selectedDepartment={selectedDepartment} />}

              {activeTab === "staffing" && <StaffingTab practices={practices} currentMonth={currentMonth} currentYear={currentYear} lynkPracticeId={lynkPracticeId} departmentsByPractice={departmentsByPractice} />}


              {activeTab === "users" && <UserManagement />}

              {activeTab === "population-health" && (
                <PopulationHealth
                  apiPath={`/api/admin/population-health${selectedPracticeId !== "all" ? `?practiceId=${selectedPracticeId}` : ""}`}
                  patientLinkBase="/admin"
                  onOpenPatient={(id) => setPopHealthPatientId(id)}
                />
              )}

              {activeTab === "flags" && <PatientFlagsManager practices={practices} />}

              {activeTab === "audit" && <AuditTrailViewer />}

              {activeTab === "admin-reports" && <ClinicalAdminReports />}

              {activeTab === "directory" && <TeamDirectory effectiveRole={effectiveRole} />}

              {activeTab === "sync" && (
                <div className="max-w-4xl space-y-6">
                  <div>
                    <h2 className="text-2xl font-headline font-bold text-slate-800">Data Sync</h2>
                    <p className="text-sm text-slate-500 mt-1">Run ThoroughCare and revenue synchronization jobs. Sync operations run in the background — you can navigate away while they complete.</p>
                  </div>

                  {/* TC Time Log Syncs */}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">ThoroughCare Time Logs</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Card className="ghost-border ambient-shadow">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <p className="font-headline font-semibold text-slate-800">Sync Current Month</p>
                              <p className="text-xs text-slate-500 mt-0.5">Pull time logs from ThoroughCare for {MONTH_NAMES[currentMonth]} {currentYear}.</p>
                            </div>
                            <RefreshCw className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
                          </div>
                          {syncing && syncStatus && (
                            <div className="mb-3">
                              <div className="flex items-center gap-2 mb-1">
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                                <span className="text-xs text-blue-700">{syncStatus.step}</span>
                              </div>
                              <div className="w-full bg-blue-100 rounded-full h-1.5">
                                <div className="bg-blue-600 h-1.5 rounded-full transition-all duration-500" style={{ width: `${syncStatus.progress}%` }} />
                              </div>
                            </div>
                          )}
                          {!syncing && syncStatus?.status === "completed" && (
                            <div className="flex items-center gap-1.5 text-xs text-green-700 mb-3">
                              <CheckCircle2 className="w-3.5 h-3.5" />{syncStatus.details}
                              <button className="ml-auto text-slate-400 hover:text-slate-600" onClick={() => setSyncStatus(null)}>✕</button>
                            </div>
                          )}
                          {!syncing && syncStatus?.status === "error" && (
                            <div className="flex items-center gap-1.5 text-xs text-red-700 mb-3">
                              <AlertCircle className="w-3.5 h-3.5" />{syncStatus.details}
                              <button className="ml-auto text-slate-400 hover:text-slate-600" onClick={() => setSyncStatus(null)}>✕</button>
                            </div>
                          )}
                          <Button size="sm" onClick={handleSync} disabled={syncing} className="gap-1.5 text-xs w-full justify-center bg-blue-600 hover:bg-blue-700 text-white rounded-full">
                            {syncing ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Syncing...</> : <><RefreshCw className="w-3.5 h-3.5" />Sync {MONTH_NAMES[currentMonth]}</>}
                          </Button>
                        </CardContent>
                      </Card>
                      <Card className="ghost-border ambient-shadow">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <p className="font-headline font-semibold text-slate-800">Sync 24 Months</p>
                              <p className="text-xs text-slate-500 mt-0.5">Pull time logs for the last 24 months from ThoroughCare.</p>
                            </div>
                            <Activity className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
                          </div>
                          <Button size="sm" onClick={handleHistoricalSync} disabled={syncing} className="gap-1.5 text-xs w-full justify-center bg-blue-600 hover:bg-blue-700 text-white rounded-full">
                            {syncing ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Syncing...</> : <><Activity className="w-3.5 h-3.5" />Sync 24 Months</>}
                          </Button>
                        </CardContent>
                      </Card>
                    </div>
                  </div>

                  {/* Revenue Syncs */}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Revenue Data</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Card className="ghost-border ambient-shadow">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <p className="font-headline font-semibold text-slate-800">Sync Revenue — Current Month</p>
                              <p className="text-xs text-slate-500 mt-0.5">Pull revenue snapshots for {MONTH_NAMES[currentMonth]} {currentYear}.</p>
                            </div>
                            <DollarSign className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                          </div>
                          <Button size="sm" onClick={handleRevenueSync} disabled={syncing} className="gap-1.5 text-xs w-full justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-full">
                            {syncing ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Syncing...</> : <><DollarSign className="w-3.5 h-3.5" />Sync Revenue</>}
                          </Button>
                        </CardContent>
                      </Card>
                      <Card className="ghost-border ambient-shadow">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <p className="font-headline font-semibold text-slate-800">Sync Revenue — 24 Months</p>
                              <p className="text-xs text-slate-500 mt-0.5">Pull revenue snapshots for the last 24 months.</p>
                            </div>
                            <TrendingUp className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                          </div>
                          <Button size="sm" onClick={handleHistoricalRevenueSync} disabled={syncing} className="gap-1.5 text-xs w-full justify-center bg-emerald-600 hover:bg-emerald-700 text-white rounded-full">
                            {syncing ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Syncing...</> : <><TrendingUp className="w-3.5 h-3.5" />Sync 24 Mo Revenue</>}
                          </Button>
                        </CardContent>
                      </Card>
                    </div>
                  </div>

                  {/* Patient Syncs */}
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Patient Data</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Card className="ghost-border ambient-shadow">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between mb-4">
                            <div>
                              <p className="font-headline font-semibold text-slate-800">Bulk Patient Sync</p>
                              <p className="text-xs text-slate-500 mt-0.5">Sync full clinical data for all matched patients from ThoroughCare. Runs sequentially — may take several hours for large practices.</p>
                            </div>
                            <Users className="w-5 h-5 text-violet-500 shrink-0 mt-0.5" />
                          </div>
                          <div className="flex items-center gap-2 mb-3">
                            <label className="text-xs font-medium text-slate-600">Practice:</label>
                            <select className="text-xs border border-slate-200 rounded px-2 py-1 bg-white flex-1" value={bulkSyncPracticeId} onChange={(e) => setBulkSyncPracticeId(e.target.value)} disabled={bulkSyncStatus?.status === "running"}>
                              <option value="all">All Practices</option>
                              {practices.filter(p => p.status === "active").map(p => (<option key={p.id} value={String(p.id)}>{p.name}</option>))}
                            </select>
                          </div>
                          {bulkSyncStatus?.status === "running" && (
                            <div className="mb-3">
                              <div className="flex justify-between text-xs text-violet-600 mb-1">
                                <span>{bulkSyncStatus.completed} / {bulkSyncStatus.total} patients</span>
                                <span>{Math.round((bulkSyncStatus.completed / Math.max(bulkSyncStatus.total, 1)) * 100)}%</span>
                              </div>
                              <div className="w-full bg-violet-100 rounded-full h-1.5">
                                <div className="bg-violet-600 h-1.5 rounded-full transition-all duration-500" style={{ width: `${bulkSyncStatus.total > 0 ? Math.round((bulkSyncStatus.completed / bulkSyncStatus.total) * 100) : 0}%` }} />
                              </div>
                            </div>
                          )}
                          {bulkSyncStatus?.status === "completed" && (
                            <div className="flex items-center gap-1.5 text-xs text-green-700 mb-3">
                              <CheckCircle2 className="w-3.5 h-3.5" />Completed — {bulkSyncStatus.completed} synced, {bulkSyncStatus.failed} failed.
                            </div>
                          )}
                          {bulkSyncStatus?.status === "error" && (
                            <p className="text-xs text-red-600 mb-3">{bulkSyncStatus.errors?.[0] || "An error occurred"}</p>
                          )}
                          <Button size="sm" onClick={() => { handleBulkSync(); pollBulkStatus(); }} disabled={bulkSyncStatus?.status === "running"} className="gap-1.5 text-xs w-full justify-center bg-violet-600 hover:bg-violet-700 text-white rounded-full">
                            {bulkSyncStatus?.status === "running" ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Syncing patients...</> : <><RefreshCw className="w-3.5 h-3.5" />Start Bulk Sync</>}
                          </Button>
                        </CardContent>
                      </Card>
                      <Card className="ghost-border ambient-shadow">
                        <CardContent className="p-5">
                          <div className="flex items-start justify-between mb-4">
                            <div>
                              <p className="font-headline font-semibold text-slate-800">Re-sync Affected Patients</p>
                              <p className="text-xs text-slate-500 mt-0.5">Fixes patients synced before the full-pagination fix. Detects patients synced in the last 6 hours and re-fetches them correctly.</p>
                            </div>
                            <RefreshCw className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                          </div>
                          {resyncAffectedStatus?.status === "running" && (
                            <div className="mb-3">
                              <div className="flex justify-between text-xs text-amber-600 mb-1">
                                <span>{resyncAffectedStatus.completed} / {resyncAffectedStatus.total} patients</span>
                                <span>{Math.round((resyncAffectedStatus.completed / Math.max(resyncAffectedStatus.total, 1)) * 100)}%</span>
                              </div>
                              <div className="w-full bg-amber-100 rounded-full h-1.5">
                                <div className="bg-amber-500 h-1.5 rounded-full transition-all duration-500" style={{ width: `${resyncAffectedStatus.total > 0 ? Math.round((resyncAffectedStatus.completed / resyncAffectedStatus.total) * 100) : 0}%` }} />
                              </div>
                            </div>
                          )}
                          {resyncAffectedStatus?.status === "completed" && (
                            <div className="flex items-center gap-1.5 text-xs text-green-700 mb-3">
                              <CheckCircle2 className="w-3.5 h-3.5" />Completed — {resyncAffectedStatus.completed} re-synced, {resyncAffectedStatus.failed} failed.
                            </div>
                          )}
                          {resyncAffectedStatus?.status === "error" && (
                            <p className="text-xs text-red-600 mb-3">{resyncAffectedStatus.errors?.[0] || "An error occurred"}</p>
                          )}
                          <Button size="sm" onClick={() => { handleResyncAffected(); pollResyncAffectedStatus(); }} disabled={resyncAffectedStatus?.status === "running"} className="gap-1.5 text-xs w-full justify-center bg-amber-600 hover:bg-amber-700 text-white rounded-full">
                            {resyncAffectedStatus?.status === "running" ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Re-syncing...</> : <><RefreshCw className="w-3.5 h-3.5" />Start Re-sync</>}
                          </Button>
                        </CardContent>
                      </Card>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "calendar" && <AdminCalendar practices={practices} />}

              {activeTab === "practices" && (() => {
                const otherPractices = practices.filter(p => p.id !== lynkPracticeId);
                const lynkDepts = lynkPracticeId && departmentsByPractice[lynkPracticeId] ? departmentsByPractice[lynkPracticeId] : [];

                if (practiceDetailId !== null) {
                  const detailPractice = practices.find(p => p.id === practiceDetailId);
                  if (!detailPractice) return null;
                  return <PracticeDetailView practice={detailPractice} onBack={() => setPracticeDetailId(null)} onStatusChange={(updated) => setPractices(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p))} currentMonth={currentMonth} currentYear={currentYear} lynkPracticeId={lynkPracticeId} />;
                }

                const activePractices = otherPractices.filter(p => p.status === "active");
                const inactivePractices = otherPractices.filter(p => p.status !== "active");
                const showLynkDepts = practiceStatusTab === "active";
                const filteredPractices = practiceStatusTab === "active" ? activePractices : inactivePractices;
                const activeCount = activePractices.length + lynkDepts.length;
                const inactiveCount = inactivePractices.length;

                return (
                <>
                <AddPracticeDialog
                  open={showAddPractice}
                  onClose={() => setShowAddPractice(false)}
                  onSuccess={(p) => { setPractices(prev => [...prev, p as Practice]); setPracticeDetailId(p.id); }}
                />
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-base">Partner Practices</CardTitle>
                        <p className="text-xs text-slate-500">Click a practice to view details and manage billing rates.</p>
                      </div>
                      {isSuperAdmin && (
                        <Button size="sm" onClick={() => setShowAddPractice(true)} className="gap-1.5">
                          <Plus className="w-3.5 h-3.5" /> Add Practice
                        </Button>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex gap-1 mb-4 border-b">
                      <button
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                          practiceStatusTab === "active"
                            ? "border-blue-600 text-blue-700"
                            : "border-transparent text-slate-500 hover:text-slate-700"
                        }`}
                        onClick={() => setPracticeStatusTab("active")}
                      >
                        Active ({activeCount})
                      </button>
                      <button
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                          practiceStatusTab === "inactive"
                            ? "border-blue-600 text-blue-700"
                            : "border-transparent text-slate-500 hover:text-slate-700"
                        }`}
                        onClick={() => setPracticeStatusTab("inactive")}
                      >
                        Inactive ({inactiveCount})
                      </button>
                    </div>

                    {filteredPractices.length === 0 && (!showLynkDepts || lynkDepts.length === 0) ? (
                      <p className="text-sm text-slate-500 text-center py-6">
                        {practiceStatusTab === "active"
                          ? "No active practices found. Click \"Sync ThoroughCare\" on the Dashboard tab to pull practice data."
                          : "No inactive practices."}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b">
                              <th className="text-left py-2 px-3 font-medium">Practice Name</th>
                              <th className="text-left py-2 px-3 font-medium">Alias</th>
                              <th className="text-left py-2 px-3 font-medium">Departments</th>
                              <th className="text-left py-2 px-3 font-medium">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(() => {
                              const regularRows = filteredPractices
                                .filter((p: any) => p.id !== lynkPracticeId)
                                .map((p: any) => {
                                  let depts: string[] = [];
                                  try { depts = p.departments ? JSON.parse(p.departments) : []; } catch {}
                                  return { type: "practice" as const, name: p.name, practice: p, depts };
                                });
                              const deptRows = showLynkDepts ? lynkDepts.map(dept => ({ type: "dept" as const, name: dept, practice: null as any, depts: [] as string[] })) : [];
                              const allRows = [...regularRows, ...deptRows].sort((a, b) => a.name.localeCompare(b.name));
                              return allRows.map(row => row.type === "dept" ? (
                                <tr key={`lynk-${row.name}`} className="border-b hover:bg-slate-50 cursor-pointer" onClick={() => lynkPracticeId && setPracticeDetailId(lynkPracticeId)}>
                                  <td className="py-2 px-3 font-medium text-blue-700 hover:underline">{row.name}</td>
                                  <td className="py-2 px-3 text-slate-500">—</td>
                                  <td className="py-2 px-3">—</td>
                                  <td className="py-2 px-3">
                                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-700">active</span>
                                  </td>
                                </tr>
                              ) : (
                                <tr key={row.practice.id} className="border-b hover:bg-slate-50 cursor-pointer" onClick={() => setPracticeDetailId(row.practice.id)}>
                                  <td className="py-2 px-3 font-medium text-blue-700 hover:underline">{row.practice.name}</td>
                                  <td className="py-2 px-3 text-slate-500">{row.practice.thoroughcareAlias || "—"}</td>
                                  <td className="py-2 px-3">
                                    {row.depts.length > 0 ? (
                                      <div className="flex flex-wrap gap-1">
                                        {row.depts.slice(0, 5).map((d: string, i: number) => (
                                          <span key={i} className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-xs">{d.replace(/\s*\[\d+\]\s*$/, '')}</span>
                                        ))}
                                        {row.depts.length > 5 && <span className="text-xs text-slate-400">+{row.depts.length - 5} more</span>}
                                      </div>
                                    ) : "—"}
                                  </td>
                                  <td className="py-2 px-3">
                                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                      row.practice.status === "active" ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"
                                    }`}>{row.practice.status}</span>
                                  </td>
                                </tr>
                              ));
                            })()}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
                </>
                );
              })()}
            </>
          )}
        </div>
      </main>
      {drilldownTarget && (
        <DrilldownModal
          target={drilldownTarget}
          onClose={() => setDrilldownTarget(null)}
          onOpenAdminChart={(patientId, practiceId) => {
            setDrilldownTarget(null);
            setDrilldownChartPatient({ patientId, practiceId });
          }}
        />
      )}
      {drilldownChartPatient && (
        <DrilldownPatientOverlay
          practiceId={drilldownChartPatient.practiceId}
          patientId={drilldownChartPatient.patientId}
          onBack={() => setDrilldownChartPatient(null)}
        />
      )}
      {popHealthPatientId !== null && (
        <DrilldownPatientOverlay
          practiceId={0}
          patientId={popHealthPatientId}
          onBack={() => setPopHealthPatientId(null)}
        />
      )}
    </div>
  );
}
