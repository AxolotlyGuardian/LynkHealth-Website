import { Link, useLocation } from "wouter";
import { Users, ClipboardList, LayoutDashboard, LogOut, Home, CheckSquare, Calendar, FileText, FormInput, Building2, FileSpreadsheet, Mic, Globe, Target, Bell, BarChart3, Eye, Phone, MessageSquare, Headphones, Activity } from "lucide-react";
import lynkHealthLogo from "@assets/LOGO-Lynk_Health_1749182161866.png";
import { getAdminUser, hasPermission, clearAdminAuth, adminFetch, updateAdminUser } from "@/lib/admin-auth";
import TimeTracker from "@/components/clinical/time-tracker";
import { VoiceProvider, VoicePanel } from "@/components/voice";
import type { ReactNode } from "react";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface Practice {
  id: number;
  name: string;
  active?: boolean;
  status?: string;
}

interface PracticeOption {
  key: string;
  value: string;
  label: string;
  practiceId: number;
}

function buildPracticeOptions(practices: Practice[]): PracticeOption[] {
  const options: PracticeOption[] = [];
  for (const p of practices) {
    if (p.status === "inactive") continue;
    options.push({
      key: String(p.id),
      value: p.id.toString(),
      label: p.name,
      practiceId: p.id,
    });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

function parsePracticeValue(value: string): number | null {
  if (value === "all") return null;
  return parseInt(value);
}

const CARE_MANAGER_ROLES = ["care_coordinator"];

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  care_coordinator: "Care Coordinator",
  enrollment_specialist: "Enrollment Specialist",
  billing_specialist: "Billing Specialist",
  practice_admin: "Practice Admin",
};

const ROLE_PERMISSIONS: Record<string, string[]> = {
  super_admin: ["VIEW_PATIENTS", "VIEW_CLINICAL", "VIEW_TASKS", "VIEW_SCHEDULE", "VIEW_TEMPLATES", "VIEW_FORMS", "VIEW_ERA_EOB", "VIEW_DASHBOARD", "DROP_IN_ANY_PRACTICE"],
  admin: ["VIEW_PATIENTS", "VIEW_CLINICAL", "VIEW_TASKS", "VIEW_SCHEDULE", "VIEW_TEMPLATES", "VIEW_FORMS", "VIEW_ERA_EOB", "VIEW_DASHBOARD"],
  care_coordinator: ["VIEW_PATIENTS", "VIEW_CLINICAL", "VIEW_TASKS", "VIEW_SCHEDULE", "VIEW_TEMPLATES", "VIEW_FORMS"],
  enrollment_specialist: ["VIEW_PATIENTS", "VIEW_CLINICAL", "VIEW_TASKS", "VIEW_SCHEDULE", "VIEW_FORMS"],
  billing_specialist: ["VIEW_ERA_EOB", "VIEW_CLINICAL"],
  practice_admin: ["VIEW_PATIENTS", "VIEW_CLINICAL", "VIEW_TASKS", "VIEW_SCHEDULE", "VIEW_TEMPLATES", "VIEW_FORMS", "VIEW_DASHBOARD"],
};

const ALL_ROLES = ["super_admin", "admin", "care_coordinator", "enrollment_specialist", "billing_specialist", "practice_admin"];

const navItems = [
  { label: "Dashboard", path: "/clinical/dashboard", icon: Home },
  { label: "Calls", path: "/clinical/calls", icon: Phone, permission: "VIEW_PATIENTS" },
  { label: "Messages", path: "/clinical/messages", icon: MessageSquare, permission: "VIEW_PATIENTS" },
  { label: "Communications", path: "/clinical/communications", icon: Headphones, permission: "VIEW_PATIENTS" },
  { label: "Patients", path: "/clinical/patients", icon: Users, permission: "VIEW_PATIENTS" },
  { label: "Worklists", path: "/clinical/worklists", icon: ClipboardList, permission: "VIEW_CLINICAL" },
  { label: "Tasks", path: "/clinical/tasks", icon: CheckSquare, permission: "VIEW_TASKS" },
  { label: "Schedule", path: "/clinical/schedule", icon: Calendar, permission: "VIEW_SCHEDULE" },
  { label: "Templates", path: "/clinical/templates", icon: FileText, permission: "VIEW_TEMPLATES" },
  { label: "Forms", path: "/clinical/forms", icon: FormInput, permission: "VIEW_FORMS" },
  { label: "Encounters", path: "/clinical/encounters", icon: Mic, permission: "VIEW_CLINICAL" },
  { label: "Population Health", path: "/clinical/population-health", icon: Globe, permission: "VIEW_CLINICAL" },
  { label: "RPM Coordinator", path: "/clinical/rpm-coordinator", icon: Activity, permission: "VIEW_CLINICAL" },
  { label: "Care Gap Tracking", path: "/clinical/care-gap-tracking", icon: Target, permission: "VIEW_CLINICAL" },
  { label: "Alerts Center", path: "/clinical/alerts-center", icon: Bell, permission: "VIEW_CLINICAL", careManagerOnly: true },
  { label: "Analytics", path: "/clinical/analytics", icon: BarChart3, permission: "VIEW_CLINICAL" },
  { label: "Clinical Reports", path: "/clinical/clinical-reports", icon: BarChart3, permission: "VIEW_CLINICAL" },
  { label: "CSV Import", path: "/clinical/csv-import", icon: FileSpreadsheet, permission: "VIEW_CLINICAL", adminOnly: true },
  { label: "ERA/EOB", path: "/clinical/era-eob", icon: FileSpreadsheet, permission: "VIEW_ERA_EOB" },
];

const adminNavItem = { label: "Admin Platform", path: "/admin", icon: LayoutDashboard, permission: "VIEW_DASHBOARD" };

export default function ClinicalLayout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const user = getAdminUser();
  const actualRole = user?.role || "practice_admin";
  const isSuperAdmin = actualRole === "super_admin";
  const isAdminOrAbove = actualRole === "super_admin" || actualRole === "admin";

  const [viewAsRole, setViewAsRole] = useState<string>(actualRole);
  const effectiveRole = isSuperAdmin ? viewAsRole : actualRole;
  const isViewingAs = isSuperAdmin && viewAsRole !== actualRole;

  const canSwitchPractice = isAdminOrAbove ||
    hasPermission("DROP_IN_ASSIGNED_PRACTICES") || hasPermission("DROP_IN_ANY_PRACTICE");
  const [activePracticeId, setActivePracticeId] = useState<string>(user?.activePracticeId?.toString() || "all");

  const { data: practicesData } = useQuery<{ success: boolean; practices: Practice[] }>({
    queryKey: ["/api/admin/practices"],
    queryFn: () => adminFetch("/api/admin/practices").then(r => r.json()),
    enabled: canSwitchPractice,
  });

  const qc = useQueryClient();
  const practices = practicesData?.practices || [];
  const allOptions = buildPracticeOptions(practices);
  const availableOptions = isAdminOrAbove
    ? allOptions
    : allOptions.filter(opt => user?.assignedPracticeIds?.includes(opt.practiceId));

  const effectivePerms = isSuperAdmin
    ? (ROLE_PERMISSIONS[effectiveRole] ?? ROLE_PERMISSIONS["super_admin"])
    : (user?.permissions ?? []);

  const hasEffectivePerm = (perm: string) => {
    if (effectiveRole === "super_admin") return true;
    return effectivePerms.includes(perm);
  };

  const isCareManager = CARE_MANAGER_ROLES.includes(effectiveRole);

  const filteredNav = navItems.filter((item: any) => {
    if (item.careManagerOnly && !isCareManager) return false;
    if (item.adminOnly && !isAdminOrAbove) return false;
    if (!item.permission) return true;
    return hasEffectivePerm(item.permission);
  });

  const showAdminLink = !isViewingAs && (isAdminOrAbove || hasPermission("VIEW_DASHBOARD"));

  const handlePracticeSwitch = async (value: string) => {
    setActivePracticeId(value);
    const practiceId = parsePracticeValue(value);
    try {
      await adminFetch("/api/admin/switch-practice", {
        method: "POST",
        body: JSON.stringify({ practiceId }),
      });
      updateAdminUser({ activePracticeId: practiceId });
      qc.invalidateQueries({ queryKey: ["/api/clinical/dashboard/stats"] });
      qc.invalidateQueries({ queryKey: ["/api/clinical/dashboard/recent-tasks"] });
      qc.invalidateQueries({ queryKey: ["/api/clinical/dashboard/upcoming-events"] });
      qc.invalidateQueries({ queryKey: ["/api/clinical/patients"] });
    } catch (error) {
      console.error("Failed to switch practice:", error);
    }
  };

  const handleLogout = () => {
    clearAdminAuth();
    window.location.href = "/admin/login";
  };

  const showVoice = hasPermission("MAKE_VOICE_CALLS");

  return (
    <VoiceProvider>
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="h-14 bg-white/80 backdrop-blur-xl fixed top-0 left-0 right-0 z-20 flex items-center px-4 gap-4 shadow-sm relative after:absolute after:bottom-0 after:left-0 after:right-0 after:h-px after:bg-slate-100/50">
        <Link href="/clinical/dashboard" className="flex items-center gap-2 w-52 shrink-0">
          <img src={lynkHealthLogo} alt="Lynk Health" className="h-11 w-auto" />
        </Link>
        <div className="flex-1 flex items-center justify-end gap-3">
          {canSwitchPractice && availableOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <Select value={activePracticeId} onValueChange={handlePracticeSwitch}>
                <SelectTrigger className="h-8 text-xs w-44 border-slate-200">
                  <SelectValue placeholder="Select practice" />
                </SelectTrigger>
                <SelectContent>
                  {isAdminOrAbove && (
                    <SelectItem value="all">All Practices</SelectItem>
                  )}
                  {availableOptions.map(opt => (
                    <SelectItem key={opt.key} value={opt.value}>{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {user && (
            <div className="flex items-center gap-2.5 border-l border-slate-100 pl-3">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0 ${
                (() => {
                  const palette = ["bg-blue-600","bg-violet-600","bg-emerald-600","bg-amber-500","bg-rose-600","bg-cyan-600","bg-indigo-500","bg-teal-600"];
                  const n = user.name || "";
                  return palette[Array.from(n).reduce((h,c)=>(h*31+c.charCodeAt(0))&0xffff,0)%palette.length];
                })()
              }`}>
                {user.name ? user.name.trim().split(/\s+/).filter(Boolean).map(w=>w[0]).filter((_,i,a)=>i===0||i===a.length-1).join('').toUpperCase() : '?'}
              </div>
              <div className="hidden sm:block">
                <p className="text-sm font-semibold text-slate-800 leading-none">{user.name}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{ROLE_LABELS[actualRole] || actualRole}</p>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-1 mt-14">
        <aside className="w-56 bg-slate-50/50 backdrop-blur-2xl flex flex-col fixed top-14 bottom-0 z-10">

          {isSuperAdmin && (
            <div className="px-3 pt-3 pb-2">
              <p className="text-[10px] text-slate-400 uppercase tracking-wide font-semibold mb-1.5 flex items-center gap-1">
                <Eye className="w-3 h-3" /> View As
              </p>
              <Select value={viewAsRole} onValueChange={setViewAsRole}>
                <SelectTrigger className="h-7 text-xs border-slate-200 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_ROLES.map(r => (
                    <SelectItem key={r} value={r} className="text-xs">
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isViewingAs && (
                <p className="text-[10px] text-amber-600 mt-1.5 font-medium flex items-center gap-1">
                  <Eye className="w-3 h-3" />
                  Previewing as {ROLE_LABELS[viewAsRole]}
                </p>
              )}
            </div>
          )}

          <nav className="flex-1 py-2 overflow-y-auto">
            {filteredNav.map((item) => {
              const isActive = item.path === "/clinical/dashboard"
                ? location === "/clinical/dashboard" || location === "/clinical"
                : location.startsWith(item.path);
              const Icon = item.icon;
              return (
                <Link key={item.path} href={item.path}>
                  <div className={`flex items-center gap-3 px-4 py-2.5 mx-2 rounded-xl text-sm font-medium cursor-pointer transition-all duration-200 ${isActive ? "bg-white shadow-sm text-blue-600" : "text-slate-500 hover:text-blue-600 hover:translate-x-1"}`}>
                    <Icon className="w-4 h-4" style={isActive ? { strokeWidth: 2.5 } : {}} />
                    {item.label}
                  </div>
                </Link>
              );
            })}
          </nav>

          <div className="py-2 px-2 shrink-0">
            {showAdminLink && (
              <Link href={adminNavItem.path}>
                <div className={`flex items-center gap-3 px-4 py-2.5 mx-0 rounded-xl text-sm font-medium cursor-pointer transition-all duration-200 ${location.startsWith("/admin") ? "bg-white shadow-sm text-blue-600" : "text-slate-500 hover:text-blue-600 hover:translate-x-1"}`}>
                  <LayoutDashboard className="w-4 h-4" />
                  Admin Platform
                </div>
              </Link>
            )}
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-2 mt-1 text-sm font-medium text-white bg-gradient-to-r from-blue-600 to-blue-500 rounded-full transition-colors hover:from-blue-700 hover:to-blue-600"
            >
              <LogOut className="w-4 h-4" />
              Log Out
            </button>
          </div>
        </aside>

        <main className="flex-1 ml-56 min-h-[calc(100vh-56px)]">
          {isViewingAs && (
            <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 flex items-center gap-2 text-xs text-amber-700 font-medium">
              <Eye className="w-3.5 h-3.5" />
              You are previewing the clinical platform as <strong className="ml-1">{ROLE_LABELS[viewAsRole]}</strong>. Navigation reflects that role's access. Your actual permissions are still active for all data operations.
            </div>
          )}
          <div className="p-6">
            {children}
          </div>
        </main>
      </div>
      {isCareManager && <TimeTracker />}
    </div>
    </VoiceProvider>
  );
}
