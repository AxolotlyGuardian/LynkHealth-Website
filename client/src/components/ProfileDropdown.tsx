import { useState, useEffect, useRef } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  Sun, Moon, LogOut, Shield, Clock, ChevronRight,
  Bell, BadgeCheck, Activity, AlertTriangle, Monitor, Pencil, Check, X
} from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

const PALETTE = [
  "bg-blue-600", "bg-violet-600", "bg-emerald-600", "bg-amber-500",
  "bg-rose-600", "bg-cyan-600", "bg-indigo-500", "bg-teal-600",
];

function avatarColor(name: string): string {
  return PALETTE[Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) & 0xffff, 0) % PALETTE.length];
}

function initials(name: string): string {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return (p.length >= 2 ? p[0][0] + p[p.length - 1][0] : name.slice(0, 2)).toUpperCase();
}

export interface ProfileDropdownUser {
  name?: string;
  email?: string;
  role?: string;
  id?: number;
}

interface Props {
  user: ProfileDropdownUser;
  roleLabel: string;
  onSignOut: () => void;
}

function RowButton({ icon: Icon, label, onClick }: { icon: React.ElementType; label: string; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition-colors text-left"
    >
      <Icon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
      <span className="text-sm text-slate-600 dark:text-slate-300 font-medium flex-1">{label}</span>
      <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600" />
    </button>
  );
}

interface CredentialFieldProps {
  label: string;
  value: string;
  onSave: (val: string) => void;
  saving: boolean;
}

function CredentialField({ label, value, onSave, saving }: CredentialFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setDraft(value); }, [value]);
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  function commit() {
    const trimmed = draft.trim();
    if (trimmed !== value) onSave(trimmed);
    setEditing(false);
  }

  function cancel() {
    setDraft(value);
    setEditing(false);
  }

  return (
    <div className="bg-white dark:bg-slate-900 px-3 py-2 group relative">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-0.5">{label}</p>
      {editing ? (
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") commit(); if (e.key === "Escape") cancel(); }}
            className="flex-1 text-sm font-semibold bg-transparent border-b border-blue-400 outline-none text-slate-700 dark:text-slate-200 min-w-0"
            placeholder={`Enter ${label}`}
          />
          <button onClick={commit} disabled={saving} className="text-green-500 hover:text-green-600 p-0.5 shrink-0">
            <Check className="w-3.5 h-3.5" />
          </button>
          <button onClick={cancel} className="text-slate-400 hover:text-slate-600 p-0.5 shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1.5">
          <p className={`text-sm font-semibold flex-1 truncate ${value ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-600"}`}>
            {value || "—"}
          </p>
          <button
            onClick={() => setEditing(true)}
            className="opacity-0 group-hover:opacity-100 transition-opacity text-slate-400 hover:text-blue-500 p-0.5 shrink-0"
          >
            <Pencil className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
}

export function ProfileDropdown({ user, roleLabel, onSignOut }: Props) {
  const { dark, toggle } = useTheme();
  const [sessionStart] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());
  const queryClient = useQueryClient();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const sessionMins = Math.floor((now.getTime() - sessionStart.getTime()) / 60000);
  const sessionStr =
    sessionMins < 1 ? "Just started" :
    sessionMins < 60 ? `${sessionMins}m` :
    `${Math.floor(sessionMins / 60)}h ${sessionMins % 60}m`;

  const { data: meData } = useQuery<{ success: boolean; user: any }>({
    queryKey: ["/api/admin/me"],
  });

  const credentials = meData?.user ?? {};

  const mutation = useMutation({
    mutationFn: (updates: Record<string, string>) =>
      apiRequest("PATCH", "/api/admin/me/credentials", updates),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/admin/me"] }),
  });

  const fields: { label: string; key: "npi" | "deaNumber" | "ccmCertified" | "licenseState" }[] = [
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
    <Popover>
      <PopoverTrigger asChild>
        <button className="flex items-center gap-2.5 border-l border-slate-100 dark:border-white/10 pl-3 ml-1 hover:opacity-80 transition-opacity cursor-pointer select-none">
          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0 ${color}`}>
            {inits}
          </div>
          <div className="hidden sm:block text-left">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 leading-none">{name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{roleLabel}</p>
          </div>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={10}
        className="w-80 p-0 shadow-2xl rounded-2xl overflow-hidden border-0 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="bg-gradient-to-br from-blue-600 to-blue-800 dark:from-[#0d1b35] dark:to-[#060e20] px-5 py-5 text-white dark:border-b dark:border-white/[0.08]">
          <div className="flex items-center gap-3.5">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center text-white text-xl font-bold border-2 border-white/25 dark:border-white/10 ${color}`}>
              {inits}
            </div>
            <div className="min-w-0">
              <p className="font-headline font-bold text-base leading-tight text-white dark:text-slate-100">{name}</p>
              <span className="inline-flex items-center gap-1 text-[11px] bg-white/20 dark:bg-blue-500/20 text-blue-50 dark:text-blue-300 px-2 py-0.5 rounded-full mt-1 font-medium">
                {roleLabel}
              </span>
              {email && <p className="text-blue-200 dark:text-slate-400 text-[11px] mt-1.5 truncate">{email}</p>}
            </div>
          </div>
        </div>

        {/* Credential grid */}
        <div className="grid grid-cols-2 gap-px bg-slate-100 dark:bg-white/5">
          {fields.map(({ label, key }) => (
            <CredentialField
              key={key}
              label={label}
              value={credentials[key] ?? ""}
              saving={mutation.isPending}
              onSave={val => mutation.mutate({ [key]: val })}
            />
          ))}
        </div>

        {/* Actions */}
        <div className="p-2 dark:bg-slate-900">
          {/* Dark mode toggle */}
          <button
            onClick={toggle}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
          >
            {dark
              ? <Moon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              : <Sun className="w-4 h-4 text-slate-400 shrink-0" />
            }
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300 flex-1 text-left">
              {dark ? "Dark Mode" : "Light Mode"}
            </span>
            <div className={`w-10 h-[22px] rounded-full relative transition-colors ${dark ? "bg-blue-600" : "bg-slate-200"}`}>
              <div className={`absolute top-[3px] w-4 h-4 rounded-full bg-white shadow transition-all duration-200 ${dark ? "left-[22px]" : "left-[3px]"}`} />
            </div>
          </button>

          {/* Session info */}
          <div className="flex items-start gap-3 px-3 py-2.5">
            <Clock className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Session active for{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-200">{sessionStr}</span>
              </p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                HIPAA auto-logout after 30 min idle
              </p>
            </div>
          </div>

          <Separator className="my-1.5 dark:border-white/10" />

          <RowButton icon={BadgeCheck} label="Credentials & Certifications" />
          <RowButton icon={Bell} label="Notification Preferences" />
          <RowButton icon={Activity} label="My Activity & Audit Log" />
          <RowButton icon={Shield} label="Security & Privacy" />
          <RowButton icon={Monitor} label="Accessibility Settings" />

          <Separator className="my-1.5 dark:border-white/10" />

          <button
            onClick={onSignOut}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            <LogOut className="w-4 h-4 text-red-500 shrink-0" />
            <span className="text-sm font-semibold text-red-600">Sign Out</span>
          </button>
        </div>

        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-white/5">
          <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center tracking-wide">
            Lynk Health Platform · HIPAA Compliant · v2.0
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
