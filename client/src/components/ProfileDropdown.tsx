import { useState, useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import {
  Sun, Moon, LogOut, Shield, Clock, ChevronRight,
  Bell, BadgeCheck, Activity, AlertTriangle, Monitor
} from "lucide-react";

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

export function useTheme() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const s = localStorage.getItem("lynk-theme");
      if (s) return s === "dark";
      return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const el = document.documentElement;
    dark ? el.classList.add("dark") : el.classList.remove("dark");
    try { localStorage.setItem("lynk-theme", dark ? "dark" : "light"); } catch { /* noop */ }
  }, [dark]);

  return { dark, toggle: () => setDark((d) => !d) };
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

export function ProfileDropdown({ user, roleLabel, onSignOut }: Props) {
  const { dark, toggle } = useTheme();
  const [sessionStart] = useState(() => new Date());
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);

  const sessionMins = Math.floor((now.getTime() - sessionStart.getTime()) / 60000);
  const sessionStr =
    sessionMins < 1 ? "Just started" :
    sessionMins < 60 ? `${sessionMins}m` :
    `${Math.floor(sessionMins / 60)}h ${sessionMins % 60}m`;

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
        {/* Header gradient */}
        <div className="bg-gradient-to-br from-blue-600 to-blue-800 px-5 py-5 text-white">
          <div className="flex items-center gap-3.5">
            <div className={`w-14 h-14 rounded-full flex items-center justify-center text-white text-xl font-bold border-2 border-white/25 ${color}`}>
              {inits}
            </div>
            <div className="min-w-0">
              <p className="font-headline font-bold text-base leading-tight">{name}</p>
              <span className="inline-flex items-center gap-1 text-[11px] bg-white/20 text-blue-50 px-2 py-0.5 rounded-full mt-1 font-medium">
                {roleLabel}
              </span>
              {email && <p className="text-blue-200 text-[11px] mt-1.5 truncate">{email}</p>}
            </div>
          </div>
        </div>

        {/* Credential grid */}
        <div className="grid grid-cols-2 gap-px bg-slate-100 dark:bg-white/5">
          {[
            { label: "NPI Number", value: "—" },
            { label: "CCM Certified", value: "—" },
            { label: "DEA Number", value: "—" },
            { label: "License State", value: "—" },
          ].map(({ label, value }) => (
            <div key={label} className="bg-white dark:bg-slate-900 px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 mt-0.5">{value}</p>
            </div>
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
            {/* Toggle pill */}
            <div className={`w-10 h-5.5 h-[22px] rounded-full relative transition-colors ${dark ? "bg-blue-600" : "bg-slate-200"}`}>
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
