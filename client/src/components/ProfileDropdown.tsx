import { useState, useEffect, useRef } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  Sun, Moon, LogOut, Shield, Clock, ChevronRight, ChevronLeft,
  Bell, BadgeCheck, Activity, AlertTriangle, Monitor, Pencil, Check, X,
  KeyRound, Eye, EyeOff, Loader2, Type, Contrast, Zap,
} from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

const PALETTE = [
  "bg-blue-600", "bg-violet-600", "bg-emerald-600", "bg-amber-500",
  "bg-rose-600", "bg-cyan-600", "bg-indigo-500", "bg-teal-600",
];
function avatarColor(name: string) {
  return PALETTE[Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) & 0xffff, 0) % PALETTE.length];
}
function initials(name: string) {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return (p.length >= 2 ? p[0][0] + p[p.length - 1][0] : name.slice(0, 2)).toUpperCase();
}

export interface ProfileDropdownUser {
  name?: string; email?: string; role?: string; id?: number;
}
interface Props {
  user: ProfileDropdownUser;
  roleLabel: string;
  onSignOut: () => void;
}

type View = "main" | "credentials" | "notifications" | "activity" | "security" | "accessibility";

/* ─── Credential inline cell ─── */
function CredentialField({ label, value, onSave, saving }: {
  label: string; value: string; onSave: (v: string) => void; saving: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);
  function commit() { const v = draft.trim(); if (v !== value) onSave(v); setEditing(false); }
  function cancel() { setDraft(value); setEditing(false); }
  return (
    <div className="bg-white dark:bg-slate-900 px-3 py-2.5 group relative">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-0.5">{label}</p>
      {editing ? (
        <div className="flex items-center gap-1">
          <input ref={ref} value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") cancel(); }}
            className="flex-1 text-sm font-semibold bg-transparent border-b border-blue-400 outline-none text-slate-700 dark:text-slate-200 min-w-0" />
          <button onClick={commit} disabled={saving} className="text-green-500 hover:text-green-600 p-0.5 shrink-0"><Check className="w-3.5 h-3.5" /></button>
          <button onClick={cancel} className="text-slate-400 hover:text-slate-600 p-0.5 shrink-0"><X className="w-3.5 h-3.5" /></button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <p className={`text-sm font-semibold flex-1 truncate ${value ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-600"}`}>{value || "—"}</p>
          <button onClick={() => setEditing(true)} className="opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-blue-500 p-0.5 shrink-0"><Pencil className="w-3 h-3" /></button>
        </div>
      )}
    </div>
  );
}

/* ─── Sub-panel wrapper ─── */
function SubPanel({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-col dark:bg-slate-900">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 dark:border-white/[0.07]">
        <button onClick={onBack} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-slate-500 dark:text-slate-400 transition-colors">
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</span>
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

/* ─── Credentials view ─── */
function CredentialsView({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const { data: meData } = useQuery<{ success: boolean; user: any }>({ queryKey: ["/api/admin/me"] });
  const creds = meData?.user ?? {};
  const mutation = useMutation({
    mutationFn: (updates: Record<string, string>) => apiRequest("PATCH", "/api/admin/me/credentials", updates),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/me"] }),
  });
  const fields: { label: string; key: "npi" | "deaNumber" | "ccmCertified" | "licenseState"; hint: string }[] = [
    { label: "NPI Number",    key: "npi",          hint: "10-digit National Provider Identifier" },
    { label: "DEA Number",    key: "deaNumber",     hint: "Drug Enforcement Administration number" },
    { label: "CCM Certified", key: "ccmCertified",  hint: "Certification body and year (e.g. ANCC 2023)" },
    { label: "License State", key: "licenseState",  hint: "State abbreviation (e.g. TX, CA)" },
  ];
  return (
    <SubPanel title="Credentials & Certifications" onBack={onBack}>
      <div className="space-y-3">
        {fields.map(({ label, key, hint }) => (
          <FieldRow key={key} label={label} hint={hint} value={creds[key] ?? ""}
            saving={mutation.isPending} onSave={v => mutation.mutate({ [key]: v })} />
        ))}
      </div>
    </SubPanel>
  );
}

function FieldRow({ label, hint, value, onSave, saving }: {
  label: string; hint: string; value: string; onSave: (v: string) => void; saving: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);
  function commit() { const v = draft.trim(); if (v !== value) onSave(v); setEditing(false); }
  function cancel() { setDraft(value); setEditing(false); }
  return (
    <div className="rounded-xl border border-slate-100 dark:border-white/[0.07] bg-slate-50 dark:bg-white/[0.03] px-3.5 py-2.5">
      <div className="flex items-center justify-between mb-0.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
        {!editing && <button onClick={() => setEditing(true)} className="text-blue-500 hover:text-blue-600"><Pencil className="w-3 h-3" /></button>}
      </div>
      {editing ? (
        <div className="flex items-center gap-1.5">
          <input ref={ref} value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") cancel(); }}
            placeholder={hint}
            className="flex-1 text-sm bg-transparent border-b border-blue-400 outline-none text-slate-700 dark:text-slate-200 pb-0.5 min-w-0" />
          <button onClick={commit} disabled={saving} className="text-green-500 shrink-0"><Check className="w-4 h-4" /></button>
          <button onClick={cancel} className="text-slate-400 shrink-0"><X className="w-4 h-4" /></button>
        </div>
      ) : (
        <p className={`text-sm font-medium ${value ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-600 italic"}`}>
          {value || hint}
        </p>
      )}
    </div>
  );
}

/* ─── Notifications view ─── */
const NOTIF_KEYS = [
  { key: "notif_tasks",    label: "Task assignments",    desc: "When a task is assigned to you" },
  { key: "notif_alerts",   label: "Patient alerts",      desc: "Risk score and care gap alerts" },
  { key: "notif_messages", label: "New messages",        desc: "Direct messages from care team" },
  { key: "notif_billing",  label: "Billing events",      desc: "Claims and ERA updates" },
  { key: "notif_system",   label: "System updates",      desc: "Scheduled maintenance windows" },
];
const DEFAULT_NOTIF = NOTIF_KEYS.reduce((a, { key }) => ({ ...a, [key]: true }), {} as Record<string, boolean>);

function NotificationsView({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const { data: meData } = useQuery<{ success: boolean; user: any }>({ queryKey: ["/api/admin/me"] });
  const serverPrefs: Record<string, boolean> = (meData?.user?.notificationPrefs as any) ?? DEFAULT_NOTIF;
  const [prefs, setPrefs] = useState<Record<string, boolean>>(serverPrefs);

  // sync when server data loads
  useEffect(() => { setPrefs(serverPrefs); }, [meData]);

  const mutation = useMutation({
    mutationFn: (notificationPrefs: Record<string, boolean>) =>
      apiRequest("PATCH", "/api/admin/me/preferences", { notificationPrefs }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/me"] }),
  });

  function toggle(key: string) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    mutation.mutate(next);
  }

  return (
    <SubPanel title="Notification Preferences" onBack={onBack}>
      <div className="space-y-1.5">
        {NOTIF_KEYS.map(({ key, label, desc }) => (
          <div key={key} className="flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-tight">{label}</p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{desc}</p>
            </div>
            <button onClick={() => toggle(key)} disabled={mutation.isPending}
              className={`w-9 h-[20px] rounded-full relative transition-colors shrink-0 mt-0.5 ${prefs[key] ? "bg-blue-600" : "bg-slate-200 dark:bg-slate-700"}`}>
              <div className={`absolute top-[3px] w-3.5 h-3.5 rounded-full bg-white shadow transition-all duration-200 ${prefs[key] ? "left-[18px]" : "left-[3px]"}`} />
            </button>
          </div>
        ))}
        {mutation.isPending && <p className="text-[11px] text-blue-400 text-center">Saving…</p>}
      </div>
    </SubPanel>
  );
}

/* ─── Activity view ─── */
function ActivityView({ onBack }: { onBack: () => void }) {
  const { data, isLoading } = useQuery<{ success: boolean; logs: any[] }>({
    queryKey: ["/api/admin/me/activity"],
  });
  const logs = data?.logs ?? [];
  function timeAgo(d: string) {
    const diff = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }
  return (
    <SubPanel title="My Activity & Audit Log" onBack={onBack}>
      {isLoading ? (
        <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
      ) : logs.length === 0 ? (
        <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-6">No activity recorded yet.</p>
      ) : (
        <div className="space-y-0 max-h-64 overflow-y-auto -mx-4 px-4">
          {logs.map((log, i) => (
            <div key={i} className="flex items-start gap-3 py-2 border-b border-slate-50 dark:border-white/[0.04] last:border-0">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-2 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[12px] font-medium text-slate-700 dark:text-slate-300 leading-snug">{log.action?.replace(/_/g, " ")}</p>
                {log.details && <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">{typeof log.details === "object" ? JSON.stringify(log.details).slice(0, 60) : String(log.details).slice(0, 60)}</p>}
              </div>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">{log.createdAt ? timeAgo(log.createdAt) : ""}</span>
            </div>
          ))}
        </div>
      )}
    </SubPanel>
  );
}

/* ─── Security view ─── */
function SecurityView({ onBack }: { onBack: () => void }) {
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [confirm, setConfirm] = useState("");
  const [showCur, setShowCur] = useState(false); const [showNext, setShowNext] = useState(false);
  const [error, setError] = useState(""); const [success, setSuccess] = useState(false);
  const mutation = useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) => apiRequest("POST", "/api/admin/change-password", body),
    onSuccess: () => { setSuccess(true); setCur(""); setNext(""); setConfirm(""); },
    onError: (e: any) => setError(e?.message || "Failed to change password"),
  });
  function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setSuccess(false);
    if (next.length < 8) { setError("Password must be at least 8 characters"); return; }
    if (next !== confirm) { setError("Passwords do not match"); return; }
    mutation.mutate({ currentPassword: cur, newPassword: next });
  }
  return (
    <SubPanel title="Security & Privacy" onBack={onBack}>
      <form onSubmit={submit} className="space-y-3">
        <PwField label="Current password" value={cur} onChange={setCur} show={showCur} onToggle={() => setShowCur(s => !s)} />
        <PwField label="New password" value={next} onChange={setNext} show={showNext} onToggle={() => setShowNext(s => !s)} />
        <div className="rounded-xl border border-slate-100 dark:border-white/[0.07] bg-slate-50 dark:bg-white/[0.03] px-3.5 py-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Confirm new password</p>
          <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)}
            className="w-full text-sm bg-transparent outline-none text-slate-700 dark:text-slate-200" placeholder="Re-enter new password" />
        </div>
        {error && <p className="text-[12px] text-red-500 bg-red-50 dark:bg-red-900/20 rounded-lg px-3 py-2">{error}</p>}
        {success && <p className="text-[12px] text-green-600 bg-green-50 dark:bg-green-900/20 rounded-lg px-3 py-2">Password changed successfully.</p>}
        <button type="submit" disabled={mutation.isPending || !cur || !next || !confirm}
          className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl py-2.5 transition-colors">
          {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
          Change Password
        </button>
      </form>
    </SubPanel>
  );
}
function PwField({ label, value, onChange, show, onToggle }: { label: string; value: string; onChange: (v: string) => void; show: boolean; onToggle: () => void }) {
  return (
    <div className="rounded-xl border border-slate-100 dark:border-white/[0.07] bg-slate-50 dark:bg-white/[0.03] px-3.5 py-2.5">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">{label}</p>
      <div className="flex items-center gap-2">
        <input type={show ? "text" : "password"} value={value} onChange={e => onChange(e.target.value)}
          className="flex-1 text-sm bg-transparent outline-none text-slate-700 dark:text-slate-200" placeholder="••••••••" />
        <button type="button" onClick={onToggle} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 shrink-0">
          {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}

/* ─── Accessibility view ─── */
const FONT_SIZES = ["Default", "Medium", "Large"] as const;
type FontSize = typeof FONT_SIZES[number];

function applyAccessibilityToDOM(prefs: Record<string, any>) {
  const size = prefs.fontSize as FontSize | undefined;
  document.documentElement.style.fontSize = size === "Large" ? "17px" : size === "Medium" ? "15px" : "";
  prefs.highContrast
    ? document.documentElement.classList.add("high-contrast")
    : document.documentElement.classList.remove("high-contrast");
  prefs.reduceMotion
    ? document.documentElement.classList.add("reduce-motion")
    : document.documentElement.classList.remove("reduce-motion");
}

function AccessibilityView({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const { data: meData } = useQuery<{ success: boolean; user: any }>({ queryKey: ["/api/admin/me"] });
  const serverPrefs = (meData?.user?.accessibilityPrefs as Record<string, any>) ?? {};

  const [fontSize, setFontSize] = useState<FontSize>((serverPrefs.fontSize as FontSize) || "Default");
  const [highContrast, setHighContrast] = useState<boolean>(!!serverPrefs.highContrast);
  const [reduceMotion, setReduceMotion] = useState<boolean>(!!serverPrefs.reduceMotion);

  // sync when server data loads
  useEffect(() => {
    if (meData?.user?.accessibilityPrefs) {
      const p = meData.user.accessibilityPrefs as Record<string, any>;
      setFontSize((p.fontSize as FontSize) || "Default");
      setHighContrast(!!p.highContrast);
      setReduceMotion(!!p.reduceMotion);
      applyAccessibilityToDOM(p);
    }
  }, [meData]);

  const mutation = useMutation({
    mutationFn: (accessibilityPrefs: Record<string, any>) =>
      apiRequest("PATCH", "/api/admin/me/preferences", { accessibilityPrefs }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/me"] }),
  });

  function save(patch: Partial<{ fontSize: FontSize; highContrast: boolean; reduceMotion: boolean }>) {
    const next = { fontSize, highContrast, reduceMotion, ...patch };
    if (patch.fontSize !== undefined) setFontSize(patch.fontSize);
    if (patch.highContrast !== undefined) setHighContrast(patch.highContrast);
    if (patch.reduceMotion !== undefined) setReduceMotion(patch.reduceMotion);
    applyAccessibilityToDOM(next);
    mutation.mutate(next);
  }

  return (
    <SubPanel title="Accessibility Settings" onBack={onBack}>
      <div className="space-y-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Type className="w-4 h-4 text-slate-400" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Text size</p>
          </div>
          <div className="flex gap-2">
            {FONT_SIZES.map(s => (
              <button key={s} onClick={() => save({ fontSize: s })}
                className={`flex-1 rounded-xl py-2 text-xs font-semibold border transition-colors ${fontSize === s ? "bg-blue-600 text-white border-blue-600" : "border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400 hover:border-blue-400"}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          {[
            { label: "High contrast", desc: "Increases text and border contrast", icon: Contrast, val: highContrast, key: "highContrast" as const },
            { label: "Reduce motion", desc: "Disables transitions and animations", icon: Zap,      val: reduceMotion, key: "reduceMotion" as const },
          ].map(({ label, desc, icon: Icon, val, key }) => (
            <div key={label} className="flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors">
              <Icon className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200 leading-tight">{label}</p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{desc}</p>
              </div>
              <button onClick={() => save({ [key]: !val })} disabled={mutation.isPending}
                className={`w-9 h-[20px] rounded-full relative transition-colors shrink-0 mt-0.5 ${val ? "bg-blue-600" : "bg-slate-200 dark:bg-slate-700"}`}>
                <div className={`absolute top-[3px] w-3.5 h-3.5 rounded-full bg-white shadow transition-all duration-200 ${val ? "left-[18px]" : "left-[3px]"}`} />
              </button>
            </div>
          ))}
        </div>
        {mutation.isPending && <p className="text-[11px] text-blue-400 text-center">Saving…</p>}
      </div>
    </SubPanel>
  );
}

/* ─── Main dropdown ─── */
export function ProfileDropdown({ user, roleLabel, onSignOut }: Props) {
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("main");
  const [sessionStart] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());
  const queryClient = useQueryClient();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  // reset to main view when popover closes
  useEffect(() => { if (!open) setTimeout(() => setView("main"), 200); }, [open]);

  const sessionMins = Math.floor((now.getTime() - sessionStart.getTime()) / 60000);
  const sessionStr =
    sessionMins < 1 ? "Just started" :
    sessionMins < 60 ? `${sessionMins}m` :
    `${Math.floor(sessionMins / 60)}h ${sessionMins % 60}m`;

  const { data: meData } = useQuery<{ success: boolean; user: any }>({ queryKey: ["/api/admin/me"] });
  const credentials = meData?.user ?? {};

  // Apply saved accessibility settings automatically on login
  useEffect(() => {
    if (meData?.user?.accessibilityPrefs) {
      applyAccessibilityToDOM(meData.user.accessibilityPrefs as Record<string, any>);
    }
  }, [meData]);

  const credMutation = useMutation({
    mutationFn: (updates: Record<string, string>) => apiRequest("PATCH", "/api/admin/me/credentials", updates),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/me"] }),
  });

  const credFields: { label: string; key: "npi" | "deaNumber" | "ccmCertified" | "licenseState" }[] = [
    { label: "NPI Number",    key: "npi" },
    { label: "CCM Certified", key: "ccmCertified" },
    { label: "DEA Number",    key: "deaNumber" },
    { label: "License State", key: "licenseState" },
  ];

  const name = user?.name || "Unknown User";
  const email = user?.email || "";
  const color = avatarColor(name);
  const inits = initials(name);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="flex items-center gap-2.5 border-l border-slate-100 dark:border-white/10 pl-3 ml-1 hover:opacity-80 transition-opacity cursor-pointer select-none">
          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0 ${color}`}>{inits}</div>
          <div className="hidden sm:block text-left">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-none">{name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{roleLabel}</p>
          </div>
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={10} className="w-80 p-0 shadow-2xl rounded-2xl overflow-hidden border-0 dark:bg-slate-900">

        {/* ── Credentials sub-panel ── */}
        {view === "credentials" && <CredentialsView onBack={() => setView("main")} />}
        {view === "notifications" && <NotificationsView onBack={() => setView("main")} />}
        {view === "activity" && <ActivityView onBack={() => setView("main")} />}
        {view === "security" && <SecurityView onBack={() => setView("main")} />}
        {view === "accessibility" && <AccessibilityView onBack={() => setView("main")} />}

        {/* ── Main view ── */}
        {view === "main" && <>
          {/* Header */}
          <div className="bg-gradient-to-br from-blue-600 to-blue-800 dark:from-[#0d1b35] dark:to-[#060e20] px-5 py-5 text-white dark:border-b dark:border-white/[0.08]">
            <div className="flex items-center gap-3.5">
              <div className={`w-14 h-14 rounded-full flex items-center justify-center text-white text-xl font-bold border-2 border-white/25 dark:border-white/10 ${color}`}>{inits}</div>
              <div className="min-w-0">
                <p className="font-headline font-bold text-base leading-tight text-white dark:text-slate-100">{name}</p>
                <span className="inline-flex items-center gap-1 text-[11px] bg-white/20 dark:bg-blue-500/20 text-blue-50 dark:text-blue-300 px-2 py-0.5 rounded-full mt-1 font-medium">{roleLabel}</span>
                {email && <p className="text-blue-200 dark:text-slate-400 text-[11px] mt-1.5 truncate">{email}</p>}
              </div>
            </div>
          </div>

          {/* Credential grid */}
          <div className="grid grid-cols-2 gap-px bg-slate-100 dark:bg-white/5">
            {credFields.map(({ label, key }) => (
              <CredentialField key={key} label={label} value={credentials[key] ?? ""}
                saving={credMutation.isPending} onSave={v => credMutation.mutate({ [key]: v })} />
            ))}
          </div>

          {/* Actions */}
          <div className="p-2 dark:bg-slate-900">
            {/* Dark mode toggle */}
            <button onClick={toggle} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
              {dark ? <Moon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" /> : <Sun className="w-4 h-4 text-slate-400 shrink-0" />}
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300 flex-1 text-left">{dark ? "Dark Mode" : "Light Mode"}</span>
              <div className={`w-10 h-[22px] rounded-full relative transition-colors ${dark ? "bg-blue-600" : "bg-slate-200"}`}>
                <div className={`absolute top-[3px] w-4 h-4 rounded-full bg-white shadow transition-all duration-200 ${dark ? "left-[22px]" : "left-[3px]"}`} />
              </div>
            </button>

            {/* Session info */}
            <div className="flex items-start gap-3 px-3 py-2.5">
              <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Session active for <span className="font-semibold text-slate-700 dark:text-slate-200">{sessionStr}</span></p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />HIPAA auto-logout after 30 min idle</p>
              </div>
            </div>

            <Separator className="my-1.5 dark:border-white/10" />

            {([
              { icon: BadgeCheck, label: "Credentials & Certifications", target: "credentials" },
              { icon: Bell,        label: "Notification Preferences",     target: "notifications" },
              { icon: Activity,    label: "My Activity & Audit Log",       target: "activity" },
              { icon: Shield,      label: "Security & Privacy",            target: "security" },
              { icon: Monitor,     label: "Accessibility Settings",         target: "accessibility" },
            ] as const).map(({ icon: Icon, label, target }) => (
              <button key={target} onClick={() => setView(target)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left">
                <Icon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                <span className="text-sm text-slate-600 dark:text-slate-300 font-medium flex-1">{label}</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600" />
              </button>
            ))}

            <Separator className="my-1.5 dark:border-white/10" />

            <button onClick={onSignOut} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
              <LogOut className="w-4 h-4 text-red-500 shrink-0" />
              <span className="text-sm font-semibold text-red-600">Sign Out</span>
            </button>
          </div>

          <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-white/5">
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center tracking-wide">Lynk Health Platform · HIPAA Compliant · v2.0</p>
          </div>
        </>}
      </PopoverContent>
    </Popover>
  );
}
