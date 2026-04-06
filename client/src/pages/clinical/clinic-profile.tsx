import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { adminFetch, getAdminUser } from "@/lib/admin-auth";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useLocation, useParams } from "wouter";
import {
  Building2, Users, Activity, Shield, Target, Plus, Edit3, Trash2, Save,
  X, ChevronDown, ChevronUp, ToggleLeft, ToggleRight, Clock, AlertTriangle,
  ArrowLeft, Check, Info, Search, Loader2, Wand2, MapPin
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import { PRACTICE_TYPES, PLACES_OF_SERVICE, WORKLIST_COLUMN_DEFAULTS, PATIENT_MANDATORY_FIELD_OPTIONS } from "@shared/schema";
import type { WorklistColumnConfig } from "@shared/schema";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow
} from "@/components/ui/table";
import {
  Tabs, TabsContent, TabsList, TabsTrigger
} from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";

interface Practice {
  id: number;
  name: string;
  status: string;
  npi?: string | null;
  practiceType?: string | null;
  defaultPlaceOfService?: string | null;
}

interface ClinicProfile {
  id?: number;
  practiceId: number;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  ehrSystem?: string | null;
  accountManager?: string | null;
  billingContact?: string | null;
  primaryContact?: string | null;
  notes?: string | null;
  billingProviderType?: string | null;
  worklistColumnConfig?: WorklistColumnConfig | null;
  patientMandatoryFields?: string[] | null;
  ccmMaxCodes99439?: number | null;
  ccmMaxCodes99489?: number | null;
  ccmMaxCodes99437?: number | null;
  syncCareTeam?: boolean | null;
  adminOnlyTeamReassignment?: boolean | null;
  requireIcd10s?: boolean | null;
  allowVideoVisits?: boolean | null;
  showLoggedBy?: boolean | null;
}

interface ClinicProvider {
  id: number;
  practiceId: number;
  name: string;
  providerType: string;
  specialty: string | null;
  npi: string | null;
  isActive: boolean;
  ccmEnabled: boolean;
  rpmEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ClinicProgram {
  id: number;
  practiceId: number;
  programType: string;
  status: string;
  toggledBy: number | null;
  toggledByName: string | null;
  toggledAt: string;
  reason: string | null;
  discontinueMode: string | null;
}

interface ClinicProgramLog {
  id: number;
  practiceId: number;
  programType: string;
  action: string;
  status: string;
  reason: string | null;
  performedByName: string | null;
  createdAt: string;
}

interface ClinicPayer {
  id: number;
  practiceId: number;
  payerName: string;
  isEnabled: boolean;
  toggledByName: string | null;
  toggledAt: string;
}

type CareGapPriority = "primary" | "secondary" | "not_applicable";

interface ClinicCareGap {
  id: number;
  practiceId: number;
  gapName: string;
  gapCategory: string | null;
  priority: CareGapPriority;
  updatedByName: string | null;
  updatedAt: string;
}

const PROGRAM_COLORS: Record<string, string> = {
  CCM: "bg-blue-100 text-blue-700 border-blue-200",
  RPM: "bg-emerald-100 text-emerald-700 border-emerald-200",
  BHI: "bg-purple-100 text-purple-700 border-purple-200",
  PCM: "bg-amber-100 text-amber-700 border-amber-200",
};

function formatDate(s: string) {
  return new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
function formatDateTime(s: string) {
  return new Date(s).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function daysSince(s: string) {
  return Math.floor((Date.now() - new Date(s).getTime()) / (1000 * 60 * 60 * 24));
}

// ─────────────────────────────────────────────────────
// Clinic selector screen
// ─────────────────────────────────────────────────────
function ClinicSelector({ onSelect }: { onSelect: (p: Practice) => void }) {
  const [search, setSearch] = useState("");
  const [, navigate] = useLocation();
  const { data: practices = [], isLoading } = useQuery<Practice[]>({
    queryKey: ["/api/clinical/clinic-profiles"],
    queryFn: async () => {
      const r = await adminFetch("/api/clinical/clinic-profiles");
      if (!r.ok) throw new Error("Failed to load clinics");
      return r.json();
    },
  });

  const filtered = practices.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (p: Practice) => {
    navigate(`/clinical/clinic-profile/${p.id}`);
    onSelect(p);
  };

  return (
    <div className="p-6 space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Clinic Profiles</h1>
        <p className="text-sm text-slate-500 mt-1">Select a clinic to view and manage its profile</p>
      </div>
      <Input
        placeholder="Search clinics..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />
      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((p) => (
            <Card
              key={p.id}
              className="cursor-pointer hover:border-blue-300 hover:shadow-sm transition-all"
              onClick={() => handleSelect(p)}
            >
              <CardContent className="py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-100 rounded-lg">
                    <Building2 className="h-5 w-5 text-slate-600" />
                  </div>
                  <div>
                    <p className="font-medium text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-400 capitalize">{p.status}</p>
                  </div>
                </div>
                <ChevronDown className="h-4 w-4 text-slate-400 rotate-[-90deg]" />
              </CardContent>
            </Card>
          ))}
          {filtered.length === 0 && (
            <p className="text-center text-slate-400 py-8">No clinics found</p>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Core Info Tab
// ─────────────────────────────────────────────────────
function CoreInfoTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin", "practice_admin"].includes(user?.role ?? "");

  const { data, isLoading } = useQuery<{ practice: Practice; profile: ClinicProfile | null }>({
    queryKey: ["/api/clinical/clinic-profile", practiceId],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}`);
      if (!r.ok) throw new Error("Failed to load clinic profile");
      return r.json();
    },
  });

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<ClinicProfile & { name: string }>>({});

  // ── NPI Enrichment state ──────────────────────────────
  const [showEnrich, setShowEnrich] = useState(false);
  const [enrichQuery, setEnrichQuery] = useState("");
  const [enrichSearching, setEnrichSearching] = useState(false);
  const [enrichResults, setEnrichResults] = useState<any[]>([]);
  const [enrichSearched, setEnrichSearched] = useState(false);
  const [enrichSelected, setEnrichSelected] = useState<any | null>(null);
  const [overwriteAll, setOverwriteAll] = useState(false);
  const [applyingEnrich, setApplyingEnrich] = useState(false);

  const openEnrich = async () => {
    setShowEnrich(true);
    setEnrichResults([]); setEnrichSearched(false); setEnrichSelected(null); setOverwriteAll(false);
    const npi = data?.practice?.npi;
    const practiceName = data?.practice?.name ?? "";
    const profileState = data?.profile?.state ?? "";
    // Auto-search: use stored NPI if available, otherwise search by practice name
    const autoQuery = npi || practiceName;
    if (autoQuery) {
      setEnrichQuery(autoQuery);
      setEnrichSearching(true);
      try {
        const params = new URLSearchParams({ q: autoQuery, ...(profileState && !npi ? { state: profileState } : {}) });
        const r = await adminFetch(`/api/admin/npi-lookup?${params}`);
        const d = await r.json();
        const results = d.results || [];
        setEnrichResults(results);
        if (results.length === 1) setEnrichSelected(results[0]);
      } catch { /* ignore */ }
      setEnrichSearching(false); setEnrichSearched(true);
    }
  };

  const handleEnrichSearch = async () => {
    if (!enrichQuery.trim()) return;
    setEnrichSearching(true); setEnrichSearched(false); setEnrichSelected(null);
    try {
      const r = await adminFetch(`/api/admin/npi-lookup?q=${encodeURIComponent(enrichQuery.trim())}`);
      const d = await r.json();
      setEnrichResults(d.results || []);
    } catch { toast({ title: "NPI search failed", variant: "destructive" }); }
    setEnrichSearching(false); setEnrichSearched(true);
  };

  const applyEnrich = async () => {
    if (!enrichSelected) return;
    setApplyingEnrich(true);
    const p = data?.profile;
    const npiData = enrichSelected;
    const merged: Record<string, string> = {};
    const fields: Array<{ key: string; npiVal: string; label: string }> = [
      { key: "phone",   npiVal: npiData.phone,   label: "Phone" },
      { key: "address", npiVal: npiData.address,  label: "Address" },
      { key: "city",    npiVal: npiData.city,     label: "City" },
      { key: "state",   npiVal: npiData.state,    label: "State" },
      { key: "zipCode", npiVal: npiData.zipCode,  label: "ZIP" },
    ];
    for (const f of fields) {
      if (!f.npiVal) continue;
      const current = (p as any)?.[f.key];
      if (overwriteAll || !current) merged[f.key] = f.npiVal;
    }
    // Always update NPI on the practice record via the profile save endpoint
    const savePayload: any = { ...merged };
    if (npiData.npi) savePayload.npi = npiData.npi;
    try {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}`, {
        method: "PUT", body: JSON.stringify(savePayload),
      });
      if (!r.ok) throw new Error("Save failed");
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId] });
      toast({ title: "Clinic profile enriched", description: `${Object.keys(merged).length} field(s) updated from NPI Registry.` });
      setShowEnrich(false);
    } catch (e: any) {
      toast({ title: "Failed to apply NPI data", description: e.message, variant: "destructive" });
    }
    setApplyingEnrich(false);
  };

  const startEdit = () => {
    const p = data?.profile;
    const pr = data?.practice;
    setForm({
      name: pr?.name ?? "",
      phone: p?.phone ?? "",
      address: p?.address ?? "",
      city: p?.city ?? "",
      state: p?.state ?? "",
      zipCode: p?.zipCode ?? "",
      ehrSystem: p?.ehrSystem ?? "",
      accountManager: p?.accountManager ?? "",
      billingContact: p?.billingContact ?? "",
      primaryContact: p?.primaryContact ?? "",
      notes: p?.notes ?? "",
      practiceType: pr?.practiceType ?? "",
      defaultPlaceOfService: pr?.defaultPlaceOfService ?? "",
      billingProviderType: p?.billingProviderType ?? "MD",
    });
    setEditing(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (values: typeof form) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}`, {
        method: "PUT",
        body: JSON.stringify(values),
      });
      if (!r.ok) throw new Error("Failed to save");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId] });
      setEditing(false);
      toast({ title: "Clinic profile updated" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="space-y-4">{[1,2,3,4].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>;

  const pr = data?.practice;
  const p = data?.profile;

  if (editing) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Label>Clinic Name</Label>
            <Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div>
            <Label>Phone</Label>
            <Input value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <Label>Primary Contact</Label>
            <Input value={form.primaryContact ?? ""} onChange={(e) => setForm({ ...form, primaryContact: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <Label>Address</Label>
            <Input value={form.address ?? ""} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <Label>City</Label>
            <Input value={form.city ?? ""} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </div>
          <div>
            <Label>State</Label>
            <Input value={form.state ?? ""} onChange={(e) => setForm({ ...form, state: e.target.value })} />
          </div>
          <div>
            <Label>ZIP Code</Label>
            <Input value={form.zipCode ?? ""} onChange={(e) => setForm({ ...form, zipCode: e.target.value })} />
          </div>
          <div>
            <Label>Practice Type</Label>
            <Select
              value={form.practiceType || "none"}
              onValueChange={(v) => setForm({ ...form, practiceType: v === "none" ? "" : v })}
            >
              <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Not set —</SelectItem>
                {PRACTICE_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[10px] text-slate-400 mt-1">FFS = Fee-for-Service, RHC = Rural Health Clinic, FQHC = Federally Qualified, NM = Non-Medicaid</p>
          </div>
          <div>
            <Label>Default Place of Service</Label>
            <Select
              value={form.defaultPlaceOfService || "none"}
              onValueChange={(v) => setForm({ ...form, defaultPlaceOfService: v === "none" ? "" : v })}
            >
              <SelectTrigger><SelectValue placeholder="Select POS" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Not set —</SelectItem>
                {PLACES_OF_SERVICE.map((pos) => (
                  <SelectItem key={pos} value={pos}>{pos}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Billing Provider Type</Label>
            <Select
              value={form.billingProviderType || "MD"}
              onValueChange={(v) => setForm({ ...form, billingProviderType: v })}
            >
              <SelectTrigger><SelectValue placeholder="Select provider type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="MD">MD — Medical Doctor (100% Medicare allowable)</SelectItem>
                <SelectItem value="NP">NP — Nurse Practitioner (85% Medicare allowable)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[10px] text-slate-400 mt-1">Affects all revenue projections and billing calculations for this practice.</p>
          </div>
          <div>
            <Label>EHR System</Label>
            <Input value={form.ehrSystem ?? ""} onChange={(e) => setForm({ ...form, ehrSystem: e.target.value })} placeholder="e.g. AthenaHealth, Epic" />
          </div>
          <div>
            <Label>Account Manager (Lynk)</Label>
            <Input value={form.accountManager ?? ""} onChange={(e) => setForm({ ...form, accountManager: e.target.value })} />
          </div>
          <div>
            <Label>Billing Contact</Label>
            <Input value={form.billingContact ?? ""} onChange={(e) => setForm({ ...form, billingContact: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <Label>Special Protocols / Notes</Label>
            <Textarea value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} />
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
          <Button onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
            <Save className="h-4 w-4 mr-2" />
            {saveMutation.isPending ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </div>
    );
  }

  // NPI enrichment dialog — currentVal overrides the default profile lookup (used for practice-level fields like npi)
  const npiFields: Array<{ key: string; label: string; npiVal: string; currentVal?: string | null }> = enrichSelected ? [
    { key: "npi",     label: "NPI",     npiVal: enrichSelected.npi,     currentVal: data?.practice?.npi },
    { key: "phone",   label: "Phone",   npiVal: enrichSelected.phone,   currentVal: data?.profile?.phone },
    { key: "address", label: "Address", npiVal: enrichSelected.address, currentVal: data?.profile?.address },
    { key: "city",    label: "City",    npiVal: enrichSelected.city,    currentVal: data?.profile?.city },
    { key: "state",   label: "State",   npiVal: enrichSelected.state,   currentVal: data?.profile?.state },
    { key: "zipCode", label: "ZIP",     npiVal: enrichSelected.zipCode, currentVal: data?.profile?.zipCode },
  ].filter(f => f.npiVal) : [];

  const hasChanges = npiFields.some(f => overwriteAll ? f.npiVal : !(f.currentVal ?? (data?.profile as any)?.[f.key]));

  return (
    <div className="space-y-4">
      {/* NPI Enrichment Dialog */}
      <Dialog open={showEnrich} onOpenChange={v => { if (!v) setShowEnrich(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-blue-600" /> Enrich from NPI Registry
            </DialogTitle>
          </DialogHeader>

          {/* Search row — always visible */}
          <div className="flex gap-2">
            <Input
              placeholder="Practice name or 10-digit NPI"
              value={enrichQuery}
              onChange={e => setEnrichQuery(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleEnrichSearch()}
            />
            <Button variant="outline" size="sm" onClick={handleEnrichSearch} disabled={enrichSearching || !enrichQuery.trim()}>
              {enrichSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </Button>
          </div>

          {enrichSearching && (
            <p className="text-sm text-slate-400 text-center py-4">Searching NPI Registry…</p>
          )}

          {/* Result list (before selection) */}
          {!enrichSearching && enrichSearched && !enrichSelected && (
            enrichResults.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No matches found.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {enrichResults.map((r: any) => (
                  <button key={r.npi} onClick={() => setEnrichSelected(r)}
                    className="w-full text-left p-3 border rounded-lg hover:bg-blue-50 hover:border-blue-300 transition-colors">
                    <p className="font-medium text-sm">{r.name}</p>
                    <p className="text-xs text-slate-500">{[r.address, r.city, r.state, r.zipCode].filter(Boolean).join(", ")}</p>
                    <p className="text-xs text-slate-400 font-mono">NPI {r.npi}{r.specialty ? ` · ${r.specialty}` : ""}</p>
                  </button>
                ))}
              </div>
            )
          )}

          {/* Field comparison after selection */}
          {enrichSelected && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{enrichSelected.name}</p>
                  <p className="text-xs text-slate-400 font-mono">NPI {enrichSelected.npi}</p>
                </div>
                <Button variant="ghost" size="sm" className="text-xs" onClick={() => setEnrichSelected(null)}>
                  ← Change
                </Button>
              </div>

              <div className="border rounded-lg overflow-hidden text-sm">
                <div className="grid grid-cols-3 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500 border-b">
                  <span>Field</span><span>Current</span><span>NPI Registry</span>
                </div>
                {npiFields.map(f => {
                  const current = f.currentVal ?? (data?.profile as any)?.[f.key] as string | undefined;
                  const willUpdate = overwriteAll ? true : !current;
                  return (
                    <div key={f.key} className={`grid grid-cols-3 px-3 py-2 border-b last:border-0 ${willUpdate ? "bg-green-50" : "bg-white"}`}>
                      <span className="text-xs font-medium text-slate-600">{f.label}</span>
                      <span className="text-xs text-slate-400 truncate font-mono">{current || <em className="not-italic text-slate-300">empty</em>}</span>
                      <span className={`text-xs truncate font-mono ${willUpdate ? "text-green-700 font-medium" : "text-slate-400 line-through"}`}>{f.npiVal}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <input type="checkbox" id="overwrite" checked={overwriteAll} onChange={e => setOverwriteAll(e.target.checked)} className="rounded" />
                <label htmlFor="overwrite" className="text-xs text-slate-600 cursor-pointer">Overwrite existing fields too</label>
              </div>

              {!hasChanges && (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                  All fields already have values. Enable "overwrite" to update them.
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEnrich(false)}>Cancel</Button>
            <Button onClick={applyEnrich} disabled={!enrichSelected || !hasChanges || applyingEnrich}>
              {applyingEnrich ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
              Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isAdmin && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={openEnrich}>
            <Wand2 className="h-4 w-4 mr-2 text-blue-500" />
            Enrich from NPI
          </Button>
          <Button variant="outline" size="sm" onClick={startEdit}>
            <Edit3 className="h-4 w-4 mr-2" />
            Edit
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
        <InfoRow label="Clinic Name" value={pr?.name} />
        <InfoRow label="NPI" value={pr?.npi} />
        <InfoRow label="Practice Type" value={pr?.practiceType} />
        <InfoRow label="Default Place of Service" value={pr?.defaultPlaceOfService} />
        <div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-0.5">Billing Provider Type</p>
          <p className="text-sm text-slate-900">
            {p?.billingProviderType === "NP"
              ? "NP — Nurse Practitioner (85% Medicare allowable)"
              : "MD — Medical Doctor (100% Medicare allowable)"}
          </p>
        </div>
        <InfoRow label="Phone" value={p?.phone} />
        <InfoRow label="Primary Contact" value={p?.primaryContact} />
        <InfoRow label="Address" value={[p?.address, p?.city, p?.state, p?.zipCode].filter(Boolean).join(", ")} />
        <InfoRow label="EHR System" value={p?.ehrSystem} />
        <InfoRow label="Account Manager (Lynk)" value={p?.accountManager} />
        <InfoRow label="Billing Contact" value={p?.billingContact} />
        {p?.notes && (
          <div className="md:col-span-2">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">Special Protocols / Notes</p>
            <p className="text-sm text-slate-700 whitespace-pre-wrap bg-slate-50 rounded p-3">{p.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-0.5">{label}</p>
      <p className="text-sm text-slate-800">{value || <span className="text-slate-400 italic">Not set</span>}</p>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Worklist Settings Tab
// ─────────────────────────────────────────────────────
const COLUMN_LABELS: Record<keyof typeof WORKLIST_COLUMN_DEFAULTS, string> = {
  callStatus: "Call Status (icon)",
  daysSinceLastSuccessful: "Days Since Last Successful Contact",
  daysSinceLastAttempt: "Days Since Last Attempt",
  totalCallAttemptsMonth: "Total Call Attempts (Month)",
  unsuccessfulStreak: "Unsuccessful Call Streak",
  followUpDate: "Next Follow-up Date",
  language: "Patient Language",
  provider: "Provider",
  careManager: "Care Manager",
  primaryProvider: "Primary Provider",
  department: "Department",
  riskScore: "Risk Score",
  coverage: "Insurance Coverage",
  lastPcpVisit: "Last PCP Visit",
};

const MANDATORY_FIELD_LABELS: Record<string, string> = {
  address: "Address",
  careManagerId: "Care Manager",
  city: "City",
  departmentId: "Department",
  ehrId: "EHR ID",
  email: "Email",
  homePhone: "Home Phone",
  language: "Language",
  mobilePhone: "Mobile Phone",
  physicianId: "Physician",
  placeOfService: "Place of Service",
  preferredPhone: "Preferred Phone",
  state: "State",
  workPhone: "Work Phone",
  zip: "ZIP Code",
  riskLevel: "Risk Level",
};

function WorklistSettingsTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin", "practice_admin"].includes(user?.role ?? "");

  const { data, isLoading } = useQuery<{ practice: Practice; profile: ClinicProfile | null }>({
    queryKey: ["/api/clinical/clinic-profile", practiceId],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}`);
      if (!r.ok) throw new Error("Failed to load clinic profile");
      return r.json();
    },
  });

  const [cols, setCols] = useState<Record<string, boolean>>({});
  const [mandatoryFields, setMandatoryFields] = useState<string[]>([]);
  const [ccm439, setCcm439] = useState(2);
  const [ccm489, setCcm489] = useState(99);
  const [ccm437, setCcm437] = useState(99);
  const [syncCareTeam, setSyncCareTeam] = useState(false);
  const [adminOnlyTeam, setAdminOnlyTeam] = useState(false);
  const [requireIcd10s, setRequireIcd10s] = useState(false);
  const [allowVideo, setAllowVideo] = useState(false);
  const [showLoggedBy, setShowLoggedBy] = useState(false);

  useEffect(() => {
    if (!data) return;
    const p = data.profile;
    const merged = { ...WORKLIST_COLUMN_DEFAULTS, ...(p?.worklistColumnConfig ?? {}) };
    setCols(merged as Record<string, boolean>);
    setMandatoryFields(p?.patientMandatoryFields ?? []);
    setCcm439(p?.ccmMaxCodes99439 ?? 2);
    setCcm489(p?.ccmMaxCodes99489 ?? 99);
    setCcm437(p?.ccmMaxCodes99437 ?? 99);
    setSyncCareTeam(p?.syncCareTeam ?? false);
    setAdminOnlyTeam(p?.adminOnlyTeamReassignment ?? false);
    setRequireIcd10s(p?.requireIcd10s ?? false);
    setAllowVideo(p?.allowVideoVisits ?? false);
    setShowLoggedBy(p?.showLoggedBy ?? false);
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}`, {
        method: "PUT",
        body: JSON.stringify({
          worklistColumnConfig: cols,
          patientMandatoryFields: mandatoryFields,
          ccmMaxCodes99439: ccm439,
          ccmMaxCodes99489: ccm489,
          ccmMaxCodes99437: ccm437,
          syncCareTeam,
          adminOnlyTeamReassignment: adminOnlyTeam,
          requireIcd10s,
          allowVideoVisits: allowVideo,
          showLoggedBy,
        }),
      });
      if (!r.ok) throw new Error("Failed to save");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId] });
      toast({ title: "Worklist settings saved" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const toggleMandatory = (field: string) => {
    setMandatoryFields(prev =>
      prev.includes(field) ? prev.filter(f => f !== field) : [...prev, field]
    );
  };

  if (isLoading) return <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>;

  return (
    <div className="space-y-6">
      {/* Worklist Columns */}
      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
          <Activity className="h-4 w-4 text-blue-500" /> Visible Worklist Columns
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(Object.keys(WORKLIST_COLUMN_DEFAULTS) as Array<keyof typeof WORKLIST_COLUMN_DEFAULTS>).map((col) => (
            <div key={col} className="flex items-center justify-between p-2.5 rounded-lg border bg-slate-50">
              <span className="text-sm text-slate-700">{COLUMN_LABELS[col]}</span>
              <Switch
                checked={!!cols[col]}
                onCheckedChange={(v) => setCols(prev => ({ ...prev, [col]: v }))}
                disabled={!isAdmin}
              />
            </div>
          ))}
        </div>
      </div>

      <Separator />

      {/* CCM Code Limits */}
      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
          <Shield className="h-4 w-4 text-blue-500" /> CCM Billing Code Limits (per month)
        </h3>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <Label className="text-xs">Max 99439 codes</Label>
            <Input type="number" min={0} max={99} value={ccm439}
              onChange={e => setCcm439(parseInt(e.target.value) || 0)} disabled={!isAdmin} />
            <p className="text-[10px] text-slate-400 mt-1">Default: 2</p>
          </div>
          <div>
            <Label className="text-xs">Max 99489 codes</Label>
            <Input type="number" min={0} max={99} value={ccm489}
              onChange={e => setCcm489(parseInt(e.target.value) || 0)} disabled={!isAdmin} />
            <p className="text-[10px] text-slate-400 mt-1">Default: unlimited</p>
          </div>
          <div>
            <Label className="text-xs">Max 99437 codes</Label>
            <Input type="number" min={0} max={99} value={ccm437}
              onChange={e => setCcm437(parseInt(e.target.value) || 0)} disabled={!isAdmin} />
            <p className="text-[10px] text-slate-400 mt-1">Default: unlimited</p>
          </div>
        </div>
      </div>

      <Separator />

      {/* Program Behavior */}
      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
          <ToggleRight className="h-4 w-4 text-blue-500" /> Program Behavior
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            { label: "Sync Care Team", desc: "Auto-sync care team from EHR", val: syncCareTeam, set: setSyncCareTeam },
            { label: "Admin-Only Team Reassignment", desc: "Only admins can reassign care team members", val: adminOnlyTeam, set: setAdminOnlyTeam },
            { label: "Require ICD-10 Codes", desc: "ICD-10 codes required before billing", val: requireIcd10s, set: setRequireIcd10s },
            { label: "Allow Video Visits", desc: "Enable telehealth video visits for this practice", val: allowVideo, set: setAllowVideo },
            { label: "Show Logged By", desc: "Show care manager name in time log entries", val: showLoggedBy, set: setShowLoggedBy },
          ].map(({ label, desc, val, set }) => (
            <div key={label} className="flex items-center justify-between p-3 rounded-lg border bg-slate-50">
              <div>
                <p className="text-sm font-medium text-slate-700">{label}</p>
                <p className="text-[10px] text-slate-400">{desc}</p>
              </div>
              <Switch checked={val} onCheckedChange={set} disabled={!isAdmin} />
            </div>
          ))}
        </div>
      </div>

      <Separator />

      {/* Patient Mandatory Fields */}
      <div>
        <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-500" /> Patient Required Fields
        </h3>
        <p className="text-xs text-slate-500 mb-3">These fields will be required when creating or editing patients for this practice.</p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {PATIENT_MANDATORY_FIELD_OPTIONS.map((field) => (
            <button
              key={field}
              type="button"
              disabled={!isAdmin}
              onClick={() => toggleMandatory(field)}
              className={`text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
                mandatoryFields.includes(field)
                  ? "border-blue-500 bg-blue-50 text-blue-700 font-medium"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {MANDATORY_FIELD_LABELS[field] ?? field}
              {mandatoryFields.includes(field) && <span className="ml-1 text-blue-400">✓</span>}
            </button>
          ))}
        </div>
      </div>

      {isAdmin && (
        <div className="flex justify-end pt-2">
          <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
            <Save className="h-4 w-4 mr-2" />
            {saveMutation.isPending ? "Saving..." : "Save Settings"}
          </Button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Providers Tab
// ─────────────────────────────────────────────────────
function ProvidersTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin", "practice_admin"].includes(user?.role ?? "");
  const [showAdd, setShowAdd] = useState(false);
  const [editProvider, setEditProvider] = useState<ClinicProvider | null>(null);
  const [newProvider, setNewProvider] = useState({ name: "", providerType: "physician", specialty: "", npi: "" });

  // ── NPI Provider Import state ────────────────────────
  const [showImport, setShowImport] = useState(false);
  const [importLastName, setImportLastName] = useState("");
  const [importFirstName, setImportFirstName] = useState("");
  const [importState, setImportState] = useState("");
  const [importSearching, setImportSearching] = useState(false);
  const [importResults, setImportResults] = useState<any[]>([]);
  const [importTotalCount, setImportTotalCount] = useState(0);
  const [importSearched, setImportSearched] = useState(false);
  const [selectedNpis, setSelectedNpis] = useState<Set<string>>(new Set());
  const [importSaving, setImportSaving] = useState(false);

  const { data: providers = [], isLoading } = useQuery<ClinicProvider[]>({
    queryKey: ["/api/clinical/clinic-profile", practiceId, "providers"],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/providers`);
      if (!r.ok) throw new Error("Failed to load providers");
      return r.json();
    },
  });

  // Fetch practice info for default import search
  const { data: profileData } = useQuery<{ practice: Practice; profile: ClinicProfile | null }>({
    queryKey: ["/api/clinical/clinic-profile", practiceId],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}`);
      if (!r.ok) throw new Error();
      return r.json();
    },
  });

  const openImport = () => {
    const practiceState = profileData?.profile?.state ?? "";
    setImportLastName(""); setImportFirstName("");
    setImportState(practiceState);
    setImportResults([]); setImportSearched(false); setImportTotalCount(0); setSelectedNpis(new Set());
    setShowImport(true);
  };

  const handleImportSearch = async () => {
    if (!importLastName.trim()) return;
    setImportSearching(true); setImportSearched(false); setSelectedNpis(new Set());
    try {
      const params = new URLSearchParams({
        last_name: importLastName.trim(),
        ...(importFirstName.trim() ? { first_name: importFirstName.trim() } : {}),
        ...(importState.trim() ? { state: importState.trim().toUpperCase() } : {}),
      });
      const r = await adminFetch(`/api/admin/npi-providers-lookup?${params}`);
      if (!r.ok) { const d = await r.json(); throw new Error(d.message || "Search failed"); }
      const d = await r.json();
      setImportResults(d.results || []);
      setImportTotalCount(d.totalCount || 0);
    } catch (e: any) {
      toast({ title: "Search failed", description: e.message, variant: "destructive" });
    }
    setImportSearching(false); setImportSearched(true);
  };

  const existingNpis = new Set(providers.map(p => p.npi).filter(Boolean));

  const toggleSelect = (npi: string) => {
    setSelectedNpis(prev => {
      const next = new Set(prev);
      next.has(npi) ? next.delete(npi) : next.add(npi);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const newOnes = importResults.filter(r => !existingNpis.has(r.npi));
    if (selectedNpis.size === newOnes.length && newOnes.length > 0) {
      setSelectedNpis(new Set());
    } else {
      setSelectedNpis(new Set(newOnes.map((r: any) => r.npi)));
    }
  };

  const handleImport = async () => {
    const toImport = importResults.filter((r: any) => selectedNpis.has(r.npi));
    if (!toImport.length) return;
    setImportSaving(true);
    let added = 0; let failed = 0;
    await Promise.all(toImport.map(async (p: any) => {
      try {
        const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/providers`, {
          method: "POST",
          body: JSON.stringify({ name: p.name, providerType: p.providerType, specialty: p.specialty, npi: p.npi }),
        });
        if (!r.ok) throw new Error();
        added++;
      } catch { failed++; }
    }));
    queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "providers"] });
    setImportSaving(false);
    setShowImport(false);
    toast({
      title: `${added} provider${added !== 1 ? "s" : ""} imported`,
      description: failed ? `${failed} failed to import.` : undefined,
    });
  };

  const addMutation = useMutation({
    mutationFn: async (body: typeof newProvider) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/providers`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error("Failed to add provider");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "providers"] });
      setShowAdd(false);
      setNewProvider({ name: "", providerType: "physician", specialty: "", npi: "" });
      toast({ title: "Provider added" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Partial<ClinicProvider> }) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/providers/${id}`, {
        method: "PUT",
        body: JSON.stringify(updates),
      });
      if (!r.ok) throw new Error("Failed to update provider");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "providers"] });
      setEditProvider(null);
      toast({ title: "Provider updated" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/providers/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("Failed to delete provider");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "providers"] });
      toast({ title: "Provider removed" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const newOnes = importResults.filter(r => !existingNpis.has(r.npi));
  const allNewSelected = newOnes.length > 0 && selectedNpis.size === newOnes.length;

  return (
    <div className="space-y-4">
      {/* NPI Provider Import Dialog */}
      <Dialog open={showImport} onOpenChange={v => { if (!v) setShowImport(false); }}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-blue-600" /> Import Providers from NPI Registry
            </DialogTitle>
          </DialogHeader>

          <p className="text-xs text-slate-500">Search by provider last name. Narrow results by adding a first name or filtering by state (2-letter code).</p>

          <div className="flex gap-2">
            <Input
              placeholder="Last name *"
              value={importLastName}
              onChange={e => setImportLastName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleImportSearch()}
              className="flex-1"
            />
            <Input
              placeholder="First name"
              value={importFirstName}
              onChange={e => setImportFirstName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleImportSearch()}
              className="flex-1"
            />
            <Input
              placeholder="State"
              value={importState}
              onChange={e => setImportState(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleImportSearch()}
              className="w-20"
              maxLength={2}
            />
            <Button variant="outline" size="sm" onClick={handleImportSearch} disabled={importSearching || !importLastName.trim()}>
              {importSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </Button>
          </div>

          {importSearching && (
            <p className="text-sm text-slate-400 text-center py-6">Searching NPI Registry…</p>
          )}

          {!importSearching && importSearched && importResults.length === 0 && (
            <p className="text-sm text-slate-500 text-center py-6">No providers found. Try a different last name or remove the state filter.</p>
          )}

          {!importSearching && importResults.length > 0 && (
            <div className="flex-1 overflow-hidden flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  {importResults.length} result{importResults.length !== 1 ? "s" : ""}
                  {importTotalCount > importResults.length ? ` (${importTotalCount} total — refine search to see more)` : ""}
                  {" · "}{newOnes.length} new · {selectedNpis.size} selected
                </span>
                <button onClick={toggleSelectAll} className="text-blue-600 hover:underline">
                  {allNewSelected ? "Deselect all" : "Select all new"}
                </button>
              </div>
              <div className="overflow-y-auto border rounded-lg divide-y text-sm flex-1 max-h-80">
                {importResults.map((r: any) => {
                  const alreadyExists = existingNpis.has(r.npi);
                  const checked = selectedNpis.has(r.npi);
                  return (
                    <label
                      key={r.npi}
                      className={`flex items-start gap-3 px-3 py-2.5 cursor-pointer transition-colors ${
                        alreadyExists ? "bg-slate-50 opacity-60 cursor-not-allowed" :
                        checked ? "bg-blue-50" : "hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={alreadyExists}
                        onChange={() => !alreadyExists && toggleSelect(r.npi)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{r.name}</span>
                          {alreadyExists && <Badge variant="outline" className="text-xs py-0">Already added</Badge>}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {r.specialty || "—"} · <span className="capitalize">{r.providerType}</span> · NPI <span className="font-mono">{r.npi}</span>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowImport(false)}>Cancel</Button>
            <Button onClick={handleImport} disabled={selectedNpis.size === 0 || importSaving}>
              {importSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Plus className="w-3.5 h-3.5 mr-1.5" />}
              Import {selectedNpis.size > 0 ? `${selectedNpis.size} Provider${selectedNpis.size !== 1 ? "s" : ""}` : "Selected"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isAdmin && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={openImport}>
            <Wand2 className="h-4 w-4 mr-2 text-blue-500" /> Import from NPI
          </Button>
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4 mr-2" /> Add Provider
          </Button>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : providers.length === 0 ? (
        <div className="text-center py-10 text-slate-400">
          <Users className="h-10 w-10 mx-auto mb-2" />
          <p>No providers added yet</p>
        </div>
      ) : (
        <div className="rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Specialty</TableHead>
                <TableHead>NPI</TableHead>
                <TableHead>Active</TableHead>
                <TableHead>CCM</TableHead>
                <TableHead>RPM</TableHead>
                {isAdmin && <TableHead className="w-16"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {providers.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="capitalize">{p.providerType}</TableCell>
                  <TableCell>{p.specialty || "—"}</TableCell>
                  <TableCell className="font-mono text-xs">{p.npi || "—"}</TableCell>
                  <TableCell>
                    {isAdmin ? (
                      <Switch
                        checked={p.isActive}
                        onCheckedChange={(v) => updateMutation.mutate({ id: p.id, updates: { isActive: v } })}
                      />
                    ) : (
                      <Badge className={p.isActive ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}>
                        {p.isActive ? "Active" : "Inactive"}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {isAdmin ? (
                      <Switch
                        checked={p.ccmEnabled}
                        onCheckedChange={(v) => updateMutation.mutate({ id: p.id, updates: { ccmEnabled: v } })}
                      />
                    ) : (
                      <span className={p.ccmEnabled ? "text-blue-600" : "text-slate-300"}>
                        {p.ccmEnabled ? <Check className="h-4 w-4" /> : "—"}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {isAdmin ? (
                      <Switch
                        checked={p.rpmEnabled}
                        onCheckedChange={(v) => updateMutation.mutate({ id: p.id, updates: { rpmEnabled: v } })}
                      />
                    ) : (
                      <span className={p.rpmEnabled ? "text-emerald-600" : "text-slate-300"}>
                        {p.rpmEnabled ? <Check className="h-4 w-4" /> : "—"}
                      </span>
                    )}
                  </TableCell>
                  {isAdmin && (
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setEditProvider(p)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-500 hover:text-red-700"
                          onClick={() => deleteMutation.mutate(p.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Provider</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input value={newProvider.name} onChange={(e) => setNewProvider({ ...newProvider, name: e.target.value })} />
            </div>
            <div>
              <Label>Provider Type</Label>
              <Select value={newProvider.providerType} onValueChange={(v) => setNewProvider({ ...newProvider, providerType: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="physician">Physician (MD/DO)</SelectItem>
                  <SelectItem value="np">Nurse Practitioner (NP)</SelectItem>
                  <SelectItem value="pa">Physician Assistant (PA)</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Specialty</Label>
              <Input value={newProvider.specialty} onChange={(e) => setNewProvider({ ...newProvider, specialty: e.target.value })} placeholder="e.g. Internal Medicine" />
            </div>
            <div>
              <Label>NPI</Label>
              <Input value={newProvider.npi} onChange={(e) => setNewProvider({ ...newProvider, npi: e.target.value })} placeholder="10-digit NPI" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={() => addMutation.mutate(newProvider)} disabled={!newProvider.name || addMutation.isPending}>
              {addMutation.isPending ? "Adding..." : "Add Provider"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editProvider} onOpenChange={(o) => !o && setEditProvider(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Provider</DialogTitle></DialogHeader>
          {editProvider && (
            <div className="space-y-3">
              <div>
                <Label>Name</Label>
                <Input value={editProvider.name} onChange={(e) => setEditProvider({ ...editProvider, name: e.target.value })} />
              </div>
              <div>
                <Label>Provider Type</Label>
                <Select value={editProvider.providerType} onValueChange={(v) => setEditProvider({ ...editProvider, providerType: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="physician">Physician (MD/DO)</SelectItem>
                    <SelectItem value="np">Nurse Practitioner (NP)</SelectItem>
                    <SelectItem value="pa">Physician Assistant (PA)</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Specialty</Label>
                <Input value={editProvider.specialty ?? ""} onChange={(e) => setEditProvider({ ...editProvider, specialty: e.target.value })} />
              </div>
              <div>
                <Label>NPI</Label>
                <Input value={editProvider.npi ?? ""} onChange={(e) => setEditProvider({ ...editProvider, npi: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditProvider(null)}>Cancel</Button>
            <Button
              onClick={() => editProvider && updateMutation.mutate({
                id: editProvider.id,
                updates: { name: editProvider.name, providerType: editProvider.providerType, specialty: editProvider.specialty, npi: editProvider.npi }
              })}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Programs Tab
// ─────────────────────────────────────────────────────
const CLINIC_PROGRAMS = ["CCM", "RPM", "BHI", "PCM"];

function ProgramsTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin"].includes(user?.role ?? "");
  const [toggleModal, setToggleModal] = useState<{ program: string; currentStatus: string } | null>(null);
  const [newStatus, setNewStatus] = useState<"stopped_enrollments" | "discontinued">("stopped_enrollments");
  const [reason, setReason] = useState("");
  const [showLogs, setShowLogs] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery<{ programs: ClinicProgram[]; logs: ClinicProgramLog[] }>({
    queryKey: ["/api/clinical/clinic-profile", practiceId, "programs"],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/programs`);
      if (!r.ok) throw new Error("Failed to load programs");
      return r.json();
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ programType, status, discontinueMode, reason }: { programType: string; status: string; discontinueMode?: string; reason?: string }) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/programs/${programType}/toggle`, {
        method: "POST",
        body: JSON.stringify({ status, discontinueMode, reason }),
      });
      if (!r.ok) throw new Error("Failed to toggle program");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "programs"] });
      setToggleModal(null);
      setReason("");
      toast({ title: "Program status updated" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const programMap = new Map(data?.programs.map((p) => [p.programType, p]) ?? []);

  const getProgramStatus = (pt: string): string => {
    return programMap.get(pt)?.status ?? "active";
  };

  const getStatusBadge = (status: string) => {
    if (status === "active") return <Badge className="bg-green-100 text-green-700">Active</Badge>;
    if (status === "stopped_enrollments") return <Badge className="bg-amber-100 text-amber-700">Stop New Enrollments</Badge>;
    return <Badge className="bg-red-100 text-red-700">Discontinued</Badge>;
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        Toggle CCM, RPM, BHI, and PCM programs on or off. Turning a program off will notify care managers and billing.
      </p>

      {isLoading ? (
        <div className="space-y-3">{CLINIC_PROGRAMS.map(i => <Skeleton key={i} className="h-24 w-full" />)}</div>
      ) : (
        <div className="space-y-3">
          {CLINIC_PROGRAMS.map((pt) => {
            const prog = programMap.get(pt);
            const status = getProgramStatus(pt);
            const isOff = status !== "active";
            const offDays = prog && isOff ? daysSince(prog.toggledAt) : 0;
            const show30DayPrompt = isOff && offDays >= 30;

            return (
              <Card key={pt} className={isOff ? "border-amber-200 bg-amber-50/30" : ""}>
                <CardContent className="py-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Badge className={`${PROGRAM_COLORS[pt]} border text-sm px-3 py-1`}>{pt}</Badge>
                      {getStatusBadge(status)}
                      {show30DayPrompt && (
                        <div className="flex items-center gap-1 text-amber-600 text-xs">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Off for {offDays}+ days — Is this still intentional?</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {isAdmin && (
                        <>
                          {isOff ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-green-300 text-green-700 hover:bg-green-50"
                              onClick={() => toggleMutation.mutate({ programType: pt, status: "active" })}
                              disabled={toggleMutation.isPending}
                            >
                              Re-enable
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              className="border-red-300 text-red-600 hover:bg-red-50"
                              onClick={() => setToggleModal({ program: pt, currentStatus: status })}
                            >
                              Turn Off
                            </Button>
                          )}
                        </>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowLogs(showLogs === pt ? null : pt)}
                      >
                        {showLogs === pt ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        History
                      </Button>
                    </div>
                  </div>
                  {prog && isOff && (
                    <div className="mt-2 text-xs text-slate-500 flex items-center gap-4">
                      <span>Changed by {prog.toggledByName ?? "Unknown"} on {formatDateTime(prog.toggledAt)}</span>
                      {prog.reason && <span>Reason: {prog.reason}</span>}
                    </div>
                  )}
                  {showLogs === pt && (
                    <div className="mt-3 pt-3 border-t border-slate-100">
                      <p className="text-xs font-medium text-slate-600 mb-2">Toggle History</p>
                      {(data?.logs ?? []).filter(l => l.programType === pt).length === 0 ? (
                        <p className="text-xs text-slate-400">No history yet</p>
                      ) : (
                        <div className="space-y-1">
                          {(data?.logs ?? []).filter(l => l.programType === pt).slice(0, 10).map((log) => (
                            <div key={log.id} className="flex items-center gap-2 text-xs text-slate-500">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>{formatDateTime(log.createdAt)}</span>
                              <span className="font-medium text-slate-700">{log.performedByName}</span>
                              <span>→ {log.status}</span>
                              {log.reason && <span className="text-slate-400 italic">({log.reason})</span>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!toggleModal} onOpenChange={(o) => !o && setToggleModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Turn Off {toggleModal?.program}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Choose how to disable this program:</p>
            <div className="space-y-2">
              <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${newStatus === "stopped_enrollments" ? "border-amber-400 bg-amber-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <input
                  type="radio"
                  className="mt-0.5"
                  checked={newStatus === "stopped_enrollments"}
                  onChange={() => setNewStatus("stopped_enrollments")}
                />
                <div>
                  <p className="text-sm font-medium">Stop new enrollments only</p>
                  <p className="text-xs text-slate-500">Existing patients remain enrolled; no new patients can be added</p>
                </div>
              </label>
              <label className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${newStatus === "discontinued" ? "border-red-400 bg-red-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <input
                  type="radio"
                  className="mt-0.5"
                  checked={newStatus === "discontinued"}
                  onChange={() => setNewStatus("discontinued")}
                />
                <div>
                  <p className="text-sm font-medium">Discontinue program entirely</p>
                  <p className="text-xs text-slate-500">Active patients will be flagged for unenrollment review</p>
                </div>
              </label>
            </div>
            <div>
              <Label>Reason (optional)</Label>
              <Textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Enter reason for disabling this program..."
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setToggleModal(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => toggleModal && toggleMutation.mutate({
                programType: toggleModal.program,
                status: newStatus,
                discontinueMode: newStatus === "discontinued" ? "discontinue_entirely" : "stop_enrollments",
                reason,
              })}
              disabled={toggleMutation.isPending}
            >
              {toggleMutation.isPending ? "Saving..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Payers Tab
// ─────────────────────────────────────────────────────
function PayersTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin", "billing_specialist", "practice_admin"].includes(user?.role ?? "");
  const [showAdd, setShowAdd] = useState(false);
  const [newPayerName, setNewPayerName] = useState("");

  const { data, isLoading } = useQuery<{ payers: ClinicPayer[]; logs: any[] }>({
    queryKey: ["/api/clinical/clinic-profile", practiceId, "payers"],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/payers`);
      if (!r.ok) throw new Error("Failed to load payers");
      return r.json();
    },
  });

  const addMutation = useMutation({
    mutationFn: async (payerName: string) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/payers`, {
        method: "POST",
        body: JSON.stringify({ payerName }),
      });
      if (!r.ok) throw new Error("Failed to add payer");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "payers"] });
      setShowAdd(false);
      setNewPayerName("");
      toast({ title: "Payer added" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isEnabled }: { id: number; isEnabled: boolean }) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/payers/${id}/toggle`, {
        method: "PUT",
        body: JSON.stringify({ isEnabled }),
      });
      if (!r.ok) throw new Error("Failed to toggle payer");
      return r.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "payers"] });
      if (data.affectedPatientCount > 0) {
        toast({
          title: "Payer disabled",
          description: `${data.affectedPatientCount} patient(s) with this payer logged. New enrollments with this payer are now blocked.`,
        });
      } else {
        toast({ title: "Payer status updated" });
      }
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/payers/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("Failed to delete payer");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "payers"] });
      toast({ title: "Payer removed" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Manage accepted insurance payers. Disabled payers block new enrollments.</p>
        {isAdmin && (
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4 mr-2" /> Add Payer
          </Button>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (data?.payers ?? []).length === 0 ? (
        <div className="text-center py-10 text-slate-400">
          <Shield className="h-10 w-10 mx-auto mb-2" />
          <p>No payers configured yet</p>
        </div>
      ) : (
        <div className="rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Payer Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last Changed</TableHead>
                <TableHead>By</TableHead>
                {isAdmin && <TableHead className="w-16"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.payers ?? []).map((payer) => (
                <TableRow key={payer.id}>
                  <TableCell className="font-medium">{payer.payerName}</TableCell>
                  <TableCell>
                    {isAdmin ? (
                      <Switch
                        checked={payer.isEnabled}
                        onCheckedChange={(v) => toggleMutation.mutate({ id: payer.id, isEnabled: v })}
                      />
                    ) : (
                      <Badge className={payer.isEnabled ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}>
                        {payer.isEnabled ? "Accepted" : "Blocked"}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-slate-500">{formatDate(payer.toggledAt)}</TableCell>
                  <TableCell className="text-sm text-slate-500">{payer.toggledByName ?? "—"}</TableCell>
                  {isAdmin && (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-700"
                        onClick={() => deleteMutation.mutate(payer.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {(data?.logs ?? []).length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Recent Changes</p>
          <div className="space-y-1">
            {(data?.logs ?? []).slice(0, 10).map((log: any) => (
              <div key={log.id} className="flex items-center gap-2 text-xs text-slate-500">
                <Clock className="h-3 w-3 shrink-0" />
                <span>{formatDateTime(log.createdAt)}</span>
                <span className="font-medium text-slate-700">{log.performedByName}</span>
                <span>{log.action} <span className="font-medium">{log.payerName}</span></span>
                {log.affectedPatientCount > 0 && (
                  <span className="text-amber-600">({log.affectedPatientCount} patients affected)</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Insurance Payer</DialogTitle></DialogHeader>
          <div>
            <Label>Payer Name</Label>
            <Input
              value={newPayerName}
              onChange={(e) => setNewPayerName(e.target.value)}
              placeholder="e.g. Medicare, Cigna, BCBS"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={() => addMutation.mutate(newPayerName)} disabled={!newPayerName || addMutation.isPending}>
              {addMutation.isPending ? "Adding..." : "Add Payer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Care Gaps Tab
// ─────────────────────────────────────────────────────
function CareGapsTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin", "practice_admin"].includes(user?.role ?? "");
  const [showAdd, setShowAdd] = useState(false);
  const [newGap, setNewGap] = useState({ gapName: "", gapCategory: "", priority: "secondary" as const });

  const { data: gaps = [], isLoading } = useQuery<ClinicCareGap[]>({
    queryKey: ["/api/clinical/clinic-profile", practiceId, "care-gaps"],
    queryFn: async () => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/care-gaps`);
      if (!r.ok) throw new Error("Failed to load care gaps");
      return r.json();
    },
  });

  const addMutation = useMutation({
    mutationFn: async (body: typeof newGap) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/care-gaps`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error("Failed to add care gap");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "care-gaps"] });
      setShowAdd(false);
      setNewGap({ gapName: "", gapCategory: "", priority: "secondary" });
      toast({ title: "Care gap added" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Partial<ClinicCareGap> }) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/care-gaps/${id}`, {
        method: "PUT",
        body: JSON.stringify(updates),
      });
      if (!r.ok) throw new Error("Failed to update care gap");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "care-gaps"] });
      toast({ title: "Care gap updated" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await adminFetch(`/api/clinical/clinic-profile/${practiceId}/care-gaps/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("Failed to delete care gap");
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/clinic-profile", practiceId, "care-gaps"] });
      toast({ title: "Care gap removed" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const getPriorityBadge = (priority: string) => {
    if (priority === "primary") return <Badge className="bg-blue-100 text-blue-700">Primary</Badge>;
    if (priority === "secondary") return <Badge className="bg-slate-100 text-slate-700">Secondary</Badge>;
    return <Badge className="bg-gray-100 text-gray-500">N/A</Badge>;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">Configure care gap priorities for this clinic.</p>
        {isAdmin && (
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4 mr-2" /> Add Care Gap
          </Button>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : gaps.length === 0 ? (
        <div className="text-center py-10 text-slate-400">
          <Target className="h-10 w-10 mx-auto mb-2" />
          <p>No care gaps configured</p>
        </div>
      ) : (
        <div className="rounded-lg border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50">
                <TableHead>Gap Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Last Updated</TableHead>
                {isAdmin && <TableHead className="w-24"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {gaps.map((gap) => (
                <TableRow key={gap.id}>
                  <TableCell className="font-medium">{gap.gapName}</TableCell>
                  <TableCell className="text-slate-500">{gap.gapCategory || "—"}</TableCell>
                  <TableCell>
                    {isAdmin ? (
                      <Select
                        value={gap.priority}
                        onValueChange={(v) => updateMutation.mutate({ id: gap.id, updates: { priority: v as CareGapPriority } })}
                      >
                        <SelectTrigger className="h-7 w-32 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="primary">Primary</SelectItem>
                          <SelectItem value="secondary">Secondary</SelectItem>
                          <SelectItem value="not_applicable">Not Applicable</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      getPriorityBadge(gap.priority)
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-slate-400">{gap.updatedByName ? `${formatDate(gap.updatedAt)} by ${gap.updatedByName}` : formatDate(gap.updatedAt)}</TableCell>
                  {isAdmin && (
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-700"
                        onClick={() => deleteMutation.mutate(gap.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add Care Gap</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Gap Name *</Label>
              <Input
                value={newGap.gapName}
                onChange={(e) => setNewGap({ ...newGap, gapName: e.target.value })}
                placeholder="e.g. A1C Testing, BP Control"
              />
            </div>
            <div>
              <Label>Category</Label>
              <Input
                value={newGap.gapCategory}
                onChange={(e) => setNewGap({ ...newGap, gapCategory: e.target.value })}
                placeholder="e.g. Diabetes, Cardiovascular"
              />
            </div>
            <div>
              <Label>Priority</Label>
              <Select value={newGap.priority} onValueChange={(v) => setNewGap({ ...newGap, priority: v as CareGapPriority })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="primary">Primary</SelectItem>
                  <SelectItem value="secondary">Secondary</SelectItem>
                  <SelectItem value="not_applicable">Not Applicable</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={() => addMutation.mutate(newGap)} disabled={!newGap.gapName || addMutation.isPending}>
              {addMutation.isPending ? "Adding..." : "Add Care Gap"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Locations Tab
// ─────────────────────────────────────────────────────
type PracticeLocation = {
  id: number;
  practiceId: number;
  name: string;
  npi: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  phone: string | null;
  fax: string | null;
  primaryContact: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
};

const EMPTY_LOC: Omit<PracticeLocation, "id" | "practiceId" | "createdAt"> = {
  name: "", npi: "", address: "", city: "", state: "", zipCode: "",
  phone: "", fax: "", primaryContact: "", notes: "", isActive: true,
};

function LocationsTab({ practiceId }: { practiceId: number }) {
  const { toast } = useToast();
  const user = getAdminUser();
  const isAdmin = ["admin", "super_admin", "practice_admin"].includes(user?.role ?? "");

  const [showDialog, setShowDialog] = useState(false);
  const [editing, setEditing] = useState<PracticeLocation | null>(null);
  const [form, setForm] = useState({ ...EMPTY_LOC });

  // ── NPI Enrichment ────────────────────────────────────
  const [enrichingLoc, setEnrichingLoc] = useState<PracticeLocation | null>(null);
  const [enrichQuery, setEnrichQuery] = useState("");
  const [enrichSearching, setEnrichSearching] = useState(false);
  const [enrichResults, setEnrichResults] = useState<any[]>([]);
  const [enrichSearched, setEnrichSearched] = useState(false);
  const [enrichSelected, setEnrichSelected] = useState<any | null>(null);
  const [overwriteAll, setOverwriteAll] = useState(false);
  const [applyingEnrich, setApplyingEnrich] = useState(false);

  const openEnrich = async (loc: PracticeLocation) => {
    setEnrichingLoc(loc);
    setEnrichResults([]); setEnrichSearched(false); setEnrichSelected(null); setOverwriteAll(false);
    const autoQuery = loc.npi || loc.name;
    setEnrichQuery(autoQuery);
    setEnrichSearching(true);
    try {
      const params = new URLSearchParams({ q: autoQuery });
      const r = await adminFetch(`/api/admin/npi-lookup?${params}`);
      const d = await r.json();
      const results = d.results || [];
      setEnrichResults(results);
      if (results.length === 1) setEnrichSelected(results[0]);
    } catch { /* ignore */ }
    setEnrichSearching(false); setEnrichSearched(true);
  };

  const handleEnrichSearch = async () => {
    if (!enrichQuery.trim()) return;
    setEnrichSearching(true); setEnrichSearched(false); setEnrichSelected(null);
    try {
      const r = await adminFetch(`/api/admin/npi-lookup?q=${encodeURIComponent(enrichQuery.trim())}`);
      const d = await r.json();
      setEnrichResults(d.results || []);
    } catch { toast({ title: "NPI search failed", variant: "destructive" }); }
    setEnrichSearching(false); setEnrichSearched(true);
  };

  const applyEnrich = async () => {
    if (!enrichSelected || !enrichingLoc) return;
    setApplyingEnrich(true);
    const fields = [
      { key: "npi",     npiVal: enrichSelected.npi },
      { key: "phone",   npiVal: enrichSelected.phone },
      { key: "address", npiVal: enrichSelected.address },
      { key: "city",    npiVal: enrichSelected.city },
      { key: "state",   npiVal: enrichSelected.state },
      { key: "zipCode", npiVal: enrichSelected.zipCode },
    ];
    const merged: Record<string, string> = {};
    for (const f of fields) {
      if (!f.npiVal) continue;
      const current = (enrichingLoc as any)[f.key];
      if (overwriteAll || !current) merged[f.key] = f.npiVal;
    }
    try {
      const r = await adminFetch(`/api/admin/practice-locations/${enrichingLoc.id}`, {
        method: "PUT", body: JSON.stringify(merged),
      });
      if (!r.ok) throw new Error("Save failed");
      invalidate();
      toast({ title: "Location enriched", description: `${Object.keys(merged).length} field(s) updated from NPI Registry.` });
      setEnrichingLoc(null);
    } catch (e: any) {
      toast({ title: "Failed to apply NPI data", description: e.message, variant: "destructive" });
    }
    setApplyingEnrich(false);
  };

  const enrichNpiFields = enrichSelected ? [
    { key: "npi",     label: "NPI",     npiVal: enrichSelected.npi,     currentVal: enrichingLoc?.npi },
    { key: "phone",   label: "Phone",   npiVal: enrichSelected.phone,   currentVal: enrichingLoc?.phone },
    { key: "address", label: "Address", npiVal: enrichSelected.address, currentVal: enrichingLoc?.address },
    { key: "city",    label: "City",    npiVal: enrichSelected.city,    currentVal: enrichingLoc?.city },
    { key: "state",   label: "State",   npiVal: enrichSelected.state,   currentVal: enrichingLoc?.state },
    { key: "zipCode", label: "ZIP",     npiVal: enrichSelected.zipCode, currentVal: enrichingLoc?.zipCode },
  ].filter(f => f.npiVal) : [];
  const enrichHasChanges = enrichNpiFields.some(f => overwriteAll ? f.npiVal : !(f.currentVal));

  const { data, isLoading } = useQuery<{ locations: PracticeLocation[] }>({
    queryKey: ["/api/admin/practices", practiceId, "practice-locations"],
    queryFn: async () => {
      const r = await adminFetch(`/api/admin/practices/${practiceId}/practice-locations`);
      if (!r.ok) throw new Error("Failed to load locations");
      return r.json();
    },
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["/api/admin/practices", practiceId, "practice-locations"] });

  const saveMutation = useMutation({
    mutationFn: async (loc: typeof form) => {
      const url = editing
        ? `/api/admin/practice-locations/${editing.id}`
        : `/api/admin/practices/${practiceId}/practice-locations`;
      const r = await adminFetch(url, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify(loc),
      });
      if (!r.ok) throw new Error("Failed to save location");
      return r.json();
    },
    onSuccess: () => {
      invalidate();
      setShowDialog(false);
      setEditing(null);
      setForm({ ...EMPTY_LOC });
      toast({ title: editing ? "Location updated" : "Location added" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const r = await adminFetch(`/api/admin/practice-locations/${id}`, { method: "DELETE" });
      if (!r.ok) throw new Error("Failed to delete location");
      return r.json();
    },
    onSuccess: () => { invalidate(); toast({ title: "Location removed" }); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function openAdd() {
    setEditing(null);
    setForm({ ...EMPTY_LOC });
    setShowDialog(true);
  }

  function openEdit(loc: PracticeLocation) {
    setEditing(loc);
    setForm({
      name: loc.name, npi: loc.npi ?? "", address: loc.address ?? "",
      city: loc.city ?? "", state: loc.state ?? "", zipCode: loc.zipCode ?? "",
      phone: loc.phone ?? "", fax: loc.fax ?? "",
      primaryContact: loc.primaryContact ?? "", notes: loc.notes ?? "",
      isActive: loc.isActive,
    });
    setShowDialog(true);
  }

  const fld = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));

  const locations = data?.locations ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">
          Individual physical sites for this practice — each may have its own location NPI, address, and contact info.
        </p>
        {isAdmin && (
          <Button size="sm" onClick={openAdd}>
            <Plus className="h-4 w-4 mr-2" /> Add Location
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-3">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
      ) : locations.length === 0 ? (
        <div className="text-center py-14 text-slate-400">
          <MapPin className="h-10 w-10 mx-auto mb-2 opacity-40" />
          <p className="font-medium">No locations added yet</p>
          <p className="text-xs mt-1">Add individual sites with their own NPI and address details</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {locations.map(loc => (
            <div key={loc.id} className="border rounded-xl p-4 bg-white shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-4 w-4 text-blue-600 flex-shrink-0" />
                  <span className="font-semibold text-slate-900 truncate">{loc.name}</span>
                  {!loc.isActive && (
                    <Badge variant="secondary" className="text-xs flex-shrink-0">Inactive</Badge>
                  )}
                </div>
                {isAdmin && (
                  <div className="flex gap-1 flex-shrink-0">
                    <Button
                      variant="ghost" size="sm"
                      className="h-7 px-2 text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                      onClick={() => openEnrich(loc)}
                    >
                      <Wand2 className="h-3.5 w-3.5 mr-1" /> Enrich
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => openEdit(loc)}>
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost" size="sm"
                      className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                      onClick={() => { if (confirm(`Remove ${loc.name}?`)) deleteMutation.mutate(loc.id); }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {loc.npi && (
                  <div className="col-span-2">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">NPI</span>
                    <p className="text-slate-800 font-mono">{loc.npi}</p>
                  </div>
                )}
                {(loc.address || loc.city) && (
                  <div className="col-span-2">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Address</span>
                    <p className="text-slate-700">
                      {[loc.address, loc.city, loc.state, loc.zipCode].filter(Boolean).join(", ")}
                    </p>
                  </div>
                )}
                {loc.phone && (
                  <div>
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Phone</span>
                    <p className="text-slate-700">{loc.phone}</p>
                  </div>
                )}
                {loc.fax && (
                  <div>
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Fax</span>
                    <p className="text-slate-700">{loc.fax}</p>
                  </div>
                )}
                {loc.primaryContact && (
                  <div className="col-span-2">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Primary Contact</span>
                    <p className="text-slate-700">{loc.primaryContact}</p>
                  </div>
                )}
                {loc.notes && (
                  <div className="col-span-2">
                    <span className="text-xs font-medium text-slate-400 uppercase tracking-wide">Notes</span>
                    <p className="text-slate-600 text-xs">{loc.notes}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* NPI Enrich Dialog */}
      <Dialog open={!!enrichingLoc} onOpenChange={open => { if (!open) setEnrichingLoc(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-blue-600" /> Enrich from NPI Registry
            </DialogTitle>
          </DialogHeader>
          {enrichingLoc && (
            <p className="text-xs text-slate-500 -mt-1">Enriching: <span className="font-medium text-slate-700">{enrichingLoc.name}</span></p>
          )}

          <div className="flex gap-2">
            <Input
              placeholder="Location name or 10-digit NPI"
              value={enrichQuery}
              onChange={e => setEnrichQuery(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleEnrichSearch()}
            />
            <Button variant="outline" size="sm" onClick={handleEnrichSearch} disabled={enrichSearching || !enrichQuery.trim()}>
              {enrichSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </Button>
          </div>

          {enrichSearching && <p className="text-sm text-slate-400 text-center py-4">Searching NPI Registry…</p>}

          {!enrichSearching && enrichSearched && !enrichSelected && (
            enrichResults.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">No matches found.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {enrichResults.map((r: any) => (
                  <button key={r.npi} onClick={() => setEnrichSelected(r)}
                    className="w-full text-left p-3 border rounded-lg hover:bg-blue-50 hover:border-blue-300 transition-colors">
                    <p className="font-medium text-sm">{r.name}</p>
                    <p className="text-xs text-slate-500">{[r.address, r.city, r.state, r.zipCode].filter(Boolean).join(", ")}</p>
                    <p className="text-xs text-slate-400 font-mono">NPI {r.npi}{r.specialty ? ` · ${r.specialty}` : ""}</p>
                  </button>
                ))}
              </div>
            )
          )}

          {enrichSelected && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">{enrichSelected.name}</p>
                  <p className="text-xs text-slate-400 font-mono">NPI {enrichSelected.npi}</p>
                </div>
                <Button variant="ghost" size="sm" className="text-xs" onClick={() => setEnrichSelected(null)}>← Change</Button>
              </div>
              <div className="border rounded-lg overflow-hidden text-sm">
                <div className="grid grid-cols-3 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500 border-b">
                  <span>Field</span><span>Current</span><span>NPI Registry</span>
                </div>
                {enrichNpiFields.map(f => {
                  const willUpdate = overwriteAll ? true : !f.currentVal;
                  return (
                    <div key={f.key} className={`grid grid-cols-3 px-3 py-2 border-b last:border-0 ${willUpdate ? "bg-green-50" : "bg-white"}`}>
                      <span className="text-xs font-medium text-slate-600">{f.label}</span>
                      <span className="text-xs text-slate-400 truncate font-mono">{f.currentVal || <em className="not-italic text-slate-300">empty</em>}</span>
                      <span className={`text-xs truncate font-mono ${willUpdate ? "text-green-700 font-medium" : "text-slate-400 line-through"}`}>{f.npiVal}</span>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="loc-overwrite" checked={overwriteAll} onChange={e => setOverwriteAll(e.target.checked)} className="rounded" />
                <label htmlFor="loc-overwrite" className="text-xs text-slate-600 cursor-pointer">Overwrite existing fields too</label>
              </div>
              {!enrichHasChanges && (
                <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                  All fields already have values. Enable "overwrite" to update them.
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setEnrichingLoc(null)}>Cancel</Button>
            <Button onClick={applyEnrich} disabled={!enrichSelected || !enrichHasChanges || applyingEnrich}>
              {applyingEnrich ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Check className="w-3.5 h-3.5 mr-1.5" />}
              Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Dialog */}
      <Dialog open={showDialog} onOpenChange={open => { setShowDialog(open); if (!open) { setEditing(null); setForm({ ...EMPTY_LOC }); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Location" : "Add Location"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-2">
            <div className="col-span-2 space-y-1">
              <Label>Location Name *</Label>
              <Input placeholder="e.g. MEA Ridgeland" value={form.name} onChange={fld("name")} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Location NPI</Label>
              <Input placeholder="10-digit NPI" value={form.npi ?? ""} onChange={fld("npi")} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Street Address</Label>
              <Input placeholder="308 Corporate Dr" value={form.address ?? ""} onChange={fld("address")} />
            </div>
            <div className="space-y-1">
              <Label>City</Label>
              <Input placeholder="Ridgeland" value={form.city ?? ""} onChange={fld("city")} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>State</Label>
                <Input placeholder="MS" maxLength={2} value={form.state ?? ""} onChange={fld("state")} />
              </div>
              <div className="space-y-1">
                <Label>ZIP</Label>
                <Input placeholder="39157" value={form.zipCode ?? ""} onChange={fld("zipCode")} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input placeholder="601-000-0000" value={form.phone ?? ""} onChange={fld("phone")} />
            </div>
            <div className="space-y-1">
              <Label>Fax</Label>
              <Input placeholder="601-000-0001" value={form.fax ?? ""} onChange={fld("fax")} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Primary Contact</Label>
              <Input placeholder="Name or role" value={form.primaryContact ?? ""} onChange={fld("primaryContact")} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Notes</Label>
              <Textarea placeholder="Any additional details…" rows={2} value={form.notes ?? ""} onChange={fld("notes")} />
            </div>
            <div className="col-span-2 flex items-center gap-3">
              <Switch
                checked={form.isActive}
                onCheckedChange={v => setForm(f => ({ ...f, isActive: v }))}
              />
              <Label>{form.isActive ? "Active" : "Inactive"}</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>Cancel</Button>
            <Button
              onClick={() => saveMutation.mutate(form)}
              disabled={!form.name.trim() || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving…" : editing ? "Save Changes" : "Add Location"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────
// Main Clinic Profile Page
// ─────────────────────────────────────────────────────
export function ClinicProfileDetail({ practiceId }: { practiceId: number }) {
  const [tab, setTab] = useState("info");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="grid grid-cols-7 w-full max-w-4xl">
        <TabsTrigger value="info" className="flex items-center gap-1.5">
          <Building2 className="h-3.5 w-3.5" /> Info
        </TabsTrigger>
        <TabsTrigger value="locations" className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5" /> Locations
        </TabsTrigger>
        <TabsTrigger value="providers" className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5" /> Providers
        </TabsTrigger>
        <TabsTrigger value="programs" className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5" /> Programs
        </TabsTrigger>
        <TabsTrigger value="payers" className="flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5" /> Payers
        </TabsTrigger>
        <TabsTrigger value="care-gaps" className="flex items-center gap-1.5">
          <Target className="h-3.5 w-3.5" /> Care Gaps
        </TabsTrigger>
        <TabsTrigger value="worklist-settings" className="flex items-center gap-1.5">
          <ToggleRight className="h-3.5 w-3.5" /> Settings
        </TabsTrigger>
      </TabsList>
      <Separator className="mt-2" />
      <TabsContent value="info" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Building2 className="h-4 w-4 text-blue-600" /> Clinic Information</CardTitle></CardHeader>
          <CardContent><CoreInfoTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="locations" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><MapPin className="h-4 w-4 text-blue-600" /> Practice Locations</CardTitle></CardHeader>
          <CardContent><LocationsTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="providers" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Users className="h-4 w-4 text-blue-600" /> Physicians & NPs</CardTitle></CardHeader>
          <CardContent><ProvidersTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="programs" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Activity className="h-4 w-4 text-blue-600" /> Program Management</CardTitle></CardHeader>
          <CardContent><ProgramsTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="payers" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Shield className="h-4 w-4 text-blue-600" /> Insurance Payers</CardTitle></CardHeader>
          <CardContent><PayersTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="care-gaps" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Target className="h-4 w-4 text-blue-600" /> Care Gap Priorities</CardTitle></CardHeader>
          <CardContent><CareGapsTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
      <TabsContent value="worklist-settings" className="mt-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><ToggleRight className="h-4 w-4 text-blue-600" /> Worklist & Program Settings</CardTitle></CardHeader>
          <CardContent><WorklistSettingsTab practiceId={practiceId} /></CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

export default function ClinicProfilePage() {
  const user = getAdminUser();
  const [, navigate] = useLocation();
  const params = useParams<{ id?: string }>();
  const deepLinkId = params?.id ? parseInt(params.id) : null;

  const [selectedPractice, setSelectedPractice] = useState<Practice | null>(null);
  const [tab, setTab] = useState("info");

  const { data: allPractices } = useQuery<Practice[]>({
    queryKey: ["/api/clinical/clinic-profiles"],
    queryFn: async () => {
      const r = await adminFetch("/api/clinical/clinic-profiles");
      if (!r.ok) throw new Error("Failed to load clinics");
      return r.json();
    },
    enabled: deepLinkId !== null && selectedPractice === null,
  });

  useEffect(() => {
    if (deepLinkId && allPractices && !selectedPractice) {
      const match = allPractices.find((p) => p.id === deepLinkId);
      if (match) setSelectedPractice(match);
    }
  }, [deepLinkId, allPractices, selectedPractice]);

  if (!selectedPractice) {
    if (deepLinkId && !allPractices) {
      return (
        <div className="p-6 space-y-2 max-w-3xl mx-auto">
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 w-full bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        </div>
      );
    }
    return <ClinicSelector onSelect={setSelectedPractice} />;
  }

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => { setSelectedPractice(null); navigate("/clinical/clinic-profile"); }}>
          <ArrowLeft className="h-4 w-4 mr-1" /> All Clinics
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <div className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-blue-600" />
          <h1 className="text-xl font-bold text-slate-900">{selectedPractice.name}</h1>
          <Badge className="bg-green-100 text-green-700 capitalize">{selectedPractice.status}</Badge>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid grid-cols-7 w-full max-w-4xl">
          <TabsTrigger value="info" className="flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> Info
          </TabsTrigger>
          <TabsTrigger value="locations" className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5" /> Locations
          </TabsTrigger>
          <TabsTrigger value="providers" className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" /> Providers
          </TabsTrigger>
          <TabsTrigger value="programs" className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5" /> Programs
          </TabsTrigger>
          <TabsTrigger value="payers" className="flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5" /> Payers
          </TabsTrigger>
          <TabsTrigger value="care-gaps" className="flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5" /> Care Gaps
          </TabsTrigger>
          <TabsTrigger value="worklist-settings" className="flex items-center gap-1.5">
            <ToggleRight className="h-3.5 w-3.5" /> Settings
          </TabsTrigger>
        </TabsList>
        <Separator className="mt-2" />

        <TabsContent value="info" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-blue-600" /> Clinic Information
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CoreInfoTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="locations" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <MapPin className="h-4 w-4 text-blue-600" /> Practice Locations
              </CardTitle>
            </CardHeader>
            <CardContent>
              <LocationsTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="providers" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="h-4 w-4 text-blue-600" /> Physicians & NPs
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ProvidersTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="programs" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-blue-600" /> Program Management
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ProgramsTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payers" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Shield className="h-4 w-4 text-blue-600" /> Insurance Payers
              </CardTitle>
            </CardHeader>
            <CardContent>
              <PayersTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="care-gaps" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Target className="h-4 w-4 text-blue-600" /> Care Gap Priorities
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CareGapsTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="worklist-settings" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ToggleRight className="h-4 w-4 text-blue-600" /> Worklist & Program Settings
              </CardTitle>
            </CardHeader>
            <CardContent>
              <WorklistSettingsTab practiceId={selectedPractice.id} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
