import { Link, useLocation } from "wouter";
import { Users, ClipboardList, LayoutDashboard, LogOut, Home, CheckSquare, Calendar, FileText, FormInput, Building2, FileSpreadsheet, Mic, Globe, Target, Zap, Bell, BarChart3, Workflow, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAdminUser, hasPermission, clearAdminAuth, adminFetch, updateAdminUser } from "@/lib/admin-auth";
import TimeTracker from "@/components/clinical/time-tracker";
import { VoiceProvider, VoicePanel } from "@/components/voice";
import type { ReactNode } from "react";
import { useState, useEffect } from "react";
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

const navItems = [
  { label: "Dashboard", path: "/clinical/dashboard", icon: Home },
  { label: "Patients", path: "/clinical/patients", icon: Users, permission: "VIEW_PATIENTS" },
  { label: "Worklists", path: "/clinical/worklists", icon: ClipboardList, permission: "VIEW_CLINICAL" },
  { label: "Tasks", path: "/clinical/tasks", icon: CheckSquare, permission: "VIEW_TASKS" },
  { label: "Schedule", path: "/clinical/schedule", icon: Calendar, permission: "VIEW_SCHEDULE" },
  { label: "Templates", path: "/clinical/templates", icon: FileText, permission: "VIEW_TEMPLATES" },
  { label: "Forms", path: "/clinical/forms", icon: FormInput, permission: "VIEW_FORMS" },
  { label: "Encounters", path: "/clinical/encounters", icon: Mic, permission: "VIEW_CLINICAL" },
  { label: "Population Health", path: "/clinical/population-health", icon: Globe, permission: "VIEW_CLINICAL" },
  { label: "Care Gap Tracking", path: "/clinical/care-gap-tracking", icon: Target, permission: "VIEW_CLINICAL" },
  { label: "Outreach Rules", path: "/clinical/outreach-rules", icon: Zap, permission: "VIEW_CLINICAL" },
  { label: "Automation", path: "/clinical/automation-rules", icon: Workflow, permission: "VIEW_CLINICAL" },
  { label: "Alerts Center", path: "/clinical/alerts-center", icon: Bell, permission: "VIEW_CLINICAL" },
  { label: "Analytics", path: "/clinical/analytics", icon: BarChart3, permission: "VIEW_CLINICAL" },
  { label: "ERA/EOB", path: "/clinical/era-eob", icon: FileSpreadsheet, permission: "VIEW_ERA_EOB" },
  { label: "Admin", path: "/admin", icon: LayoutDashboard, permission: "VIEW_DASHBOARD" },
];

export default function ClinicalLayout({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const user = getAdminUser();
  const userRole = user?.role || "practice_admin";
  const canSwitchPractice = userRole === "super_admin" || userRole === "admin" ||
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
  const availableOptions = (userRole === "super_admin" || userRole === "admin")
    ? allOptions
    : allOptions.filter(opt => user?.assignedPracticeIds?.includes(opt.practiceId));

  const filteredNav = navItems.filter(item => {
    if (!item.permission) return true;
    return hasPermission(item.permission);
  });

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

  const getRoleLabel = (role: string) => {
    const labels: Record<string, string> = {
      super_admin: "Super Admin",
      admin: "Admin",
      care_coordinator: "Care Coordinator",
      enrollment_specialist: "Enrollment Specialist",
      billing_specialist: "Billing Specialist",
      practice_admin: "Practice Admin",
    };
    return labels[role] || role;
  };

  const showVoice = hasPermission("MAKE_VOICE_CALLS");

  return (
    <VoiceProvider>
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="h-14 bg-white border-b border-slate-200 fixed top-0 left-0 right-0 z-20 flex items-center px-4 gap-4">
        <Link href="/clinical/dashboard" className="flex items-center gap-2 w-52 shrink-0">
          <span className="text-2xl font-bold text-blue-700 cursor-pointer tracking-tight">Lynk<span className="text-slate-800">Health</span></span>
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
                  {(userRole === "super_admin" || userRole === "admin") && (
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
            <div className="text-right hidden sm:block">
              <p className="text-xs font-medium text-slate-700 leading-none">{user.name}</p>
              <p className="text-[10px] text-slate-400 mt-0.5">{getRoleLabel(user.role)}</p>
            </div>
          )}
          <Button variant="ghost" size="sm" className="text-slate-400 hover:text-red-600 h-8 px-2" onClick={() => { clearAdminAuth(); window.location.href = "/admin/login"; }}>
            <LogOut className="w-4 h-4" />
          </Button>
        </div>
      </header>

      <div className="flex flex-1 mt-14">
        <aside className="w-56 bg-white border-r border-slate-200 flex flex-col fixed top-14 bottom-0 z-10">
          <nav className="flex-1 py-2 overflow-y-auto">
            {filteredNav.map((item) => {
              const isActive = item.path === "/clinical/dashboard"
                ? location === "/clinical/dashboard" || location === "/clinical"
                : location.startsWith(item.path);
              const Icon = item.icon;
              return (
                <Link key={item.path} href={item.path}>
                  <div className={`flex items-center gap-3 px-4 py-2.5 mx-2 rounded-lg text-sm font-medium cursor-pointer transition-colors ${isActive ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </div>
                </Link>
              );
            })}
          </nav>
        </aside>
        <main className="flex-1 ml-56 min-h-[calc(100vh-56px)]">
          {showVoice && <VoicePanel />}
          <div className="p-6">
            {children}
          </div>
        </main>
      </div>
      <TimeTracker />
    </div>
    </VoiceProvider>
  );
}
