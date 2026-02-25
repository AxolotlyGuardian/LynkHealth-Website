import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useLocation } from "wouter";
import {
  Heart, LogOut, Clock, CheckCircle2, MessageSquare, Send,
  Activity, Loader2, ClipboardList, ChevronRight, User,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPortalSession, clearPortalSession } from "./login";

function portalFetch(url: string, options: RequestInit = {}) {
  const session = getPortalSession();
  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.token ?? ""}`,
      ...options.headers,
    },
  });
}

interface Program { id: number; programType: string; enrolledAt: string; status: string }
interface CarePlanItem { id: number; goal: string; status: string; targetDate: string | null }
interface CarePlan { id: number; title: string; status: string; items: CarePlanItem[] }
interface Activity { totalMinutesThisMonth: number; goalMinutes: number; recentActivity: Array<{ date: string; minutes: number; activityType: string; programType: string; description: string | null }> }
interface Message { id: number; authorName: string; message: string; messageType: string; isPinned: boolean; createdAt: string }

const GOAL_STATUS_COLORS: Record<string, string> = {
  Active: "bg-blue-100 text-blue-700",
  "In Progress": "bg-amber-100 text-amber-700",
  Met: "bg-green-100 text-green-700",
  Ongoing: "bg-purple-100 text-purple-700",
};

export default function PatientPortalDashboard() {
  const [, setLocation] = useLocation();
  const session = getPortalSession();
  const [newMessage, setNewMessage] = useState("");

  useEffect(() => {
    if (!session) setLocation("/portal");
  }, [session, setLocation]);

  const { data: programs = [] } = useQuery<Program[]>({
    queryKey: ["/api/portal/programs"],
    queryFn: () => portalFetch("/api/portal/programs").then(r => r.json()),
    enabled: !!session,
  });

  const { data: carePlans = [] } = useQuery<CarePlan[]>({
    queryKey: ["/api/portal/care-plans"],
    queryFn: () => portalFetch("/api/portal/care-plans").then(r => r.json()),
    enabled: !!session,
  });

  const { data: activity } = useQuery<Activity>({
    queryKey: ["/api/portal/activity"],
    queryFn: () => portalFetch("/api/portal/activity").then(r => r.json()),
    enabled: !!session,
  });

  const { data: messages = [] } = useQuery<Message[]>({
    queryKey: ["/api/portal/messages"],
    queryFn: () => portalFetch("/api/portal/messages").then(r => r.json()),
    enabled: !!session,
  });

  const sendMessageMut = useMutation({
    mutationFn: async () => {
      const res = await portalFetch("/api/portal/messages", {
        method: "POST",
        body: JSON.stringify({ message: newMessage.trim() }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setNewMessage("");
      queryClient.invalidateQueries({ queryKey: ["/api/portal/messages"] });
    },
  });

  const logoutMut = useMutation({
    mutationFn: async () => {
      await portalFetch("/api/portal/auth/logout", { method: "POST" });
    },
    onSuccess: () => {
      clearPortalSession();
      setLocation("/portal");
    },
    onSettled: () => {
      clearPortalSession();
      setLocation("/portal");
    },
  });

  if (!session) return null;

  const timePercent = activity ? Math.min(100, Math.round((activity.totalMinutesThisMonth / activity.goalMinutes) * 100)) : 0;
  const activeGoals = carePlans.flatMap(cp => cp.items).filter(i => i.status !== "Met");
  const metGoals = carePlans.flatMap(cp => cp.items).filter(i => i.status === "Met");

  function formatRelative(dateStr: string) {
    const d = new Date(dateStr);
    const diff = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diff < 86400) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString();
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center">
              <Heart className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="font-semibold text-slate-900 text-sm">Patient Portal</p>
              <p className="text-xs text-slate-500">Welcome, {session.patient.firstName}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="gap-1 text-slate-500"
            onClick={() => logoutMut.mutate()}
            disabled={logoutMut.isPending}
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </Button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
            <User className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">{session.patient.firstName} {session.patient.lastName}</h1>
            {session.patient.id && <p className="text-sm text-slate-500">Patient Portal</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="md:col-span-1">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2 text-slate-500">
                <Clock className="w-4 h-4 text-blue-600" />
                Care Time This Month
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-slate-900">{activity?.totalMinutesThisMonth ?? 0}<span className="text-base text-slate-400 ml-1">min</span></div>
              <p className="text-xs text-slate-500 mt-1">of {activity?.goalMinutes ?? 20} min goal</p>
              <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${timePercent >= 100 ? "bg-green-500" : timePercent >= 50 ? "bg-blue-500" : "bg-amber-500"}`}
                  style={{ width: `${timePercent}%` }}
                />
              </div>
              {timePercent >= 100 && (
                <p className="text-xs text-green-600 mt-1 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Monthly goal met!</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2 text-slate-500">
                <ClipboardList className="w-4 h-4 text-purple-600" />
                Active Programs
              </CardTitle>
            </CardHeader>
            <CardContent>
              {programs.length === 0 ? (
                <p className="text-sm text-slate-400">No active programs</p>
              ) : (
                <div className="space-y-1">
                  {programs.map(p => (
                    <div key={p.id} className="flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-700">{p.programType}</span>
                      <Badge className="bg-green-100 text-green-700 text-xs">{p.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2 text-slate-500">
                <CheckCircle2 className="w-4 h-4 text-green-600" />
                Goals Progress
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex gap-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-slate-900">{activeGoals.length}</p>
                  <p className="text-xs text-slate-500">Active</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-green-600">{metGoals.length}</p>
                  <p className="text-xs text-slate-500">Achieved</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {carePlans.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600" />
                Your Care Goals
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {carePlans.flatMap(cp => cp.items).map((item, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-lg border border-slate-100">
                    <div className="flex-1">
                      <p className="text-sm font-medium text-slate-800">{item.goal}</p>
                      {item.targetDate && (
                        <p className="text-xs text-slate-400 mt-0.5">Target: {item.targetDate}</p>
                      )}
                    </div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${GOAL_STATUS_COLORS[item.status] ?? "bg-slate-100 text-slate-600"}`}>
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600" />
              Messages from Your Care Team
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              {messages.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-4">No messages yet from your care team.</p>
              ) : (
                messages.map(msg => (
                  <div key={msg.id} className={`p-3 rounded-lg border ${msg.isPinned ? "border-amber-200 bg-amber-50" : "border-slate-100 bg-slate-50"}`}>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-semibold text-slate-800">{msg.authorName}</span>
                      <span className="text-xs text-slate-400">{formatRelative(msg.createdAt)}</span>
                    </div>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap">{msg.message}</p>
                  </div>
                ))
              )}
            </div>

            <div className="border-t pt-4">
              <p className="text-sm font-medium text-slate-700 mb-2">Send a message to your care team</p>
              <div className="flex gap-2">
                <textarea
                  value={newMessage}
                  onChange={e => setNewMessage(e.target.value)}
                  placeholder="Type your message here…"
                  rows={3}
                  className="flex-1 text-sm border border-slate-200 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <Button
                  onClick={() => sendMessageMut.mutate()}
                  disabled={!newMessage.trim() || sendMessageMut.isPending}
                  className="self-end gap-1"
                >
                  {sendMessageMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {activity?.recentActivity && activity.recentActivity.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-500" />
                Recent Care Activity
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {activity.recentActivity.map((log, i) => (
                  <div key={i} className="flex items-center gap-3 text-sm">
                    <span className="text-slate-400 w-20 shrink-0 text-xs">{log.date}</span>
                    <span className="font-medium text-slate-700">{log.programType}</span>
                    <span className="text-slate-500 capitalize">{log.activityType.replace(/_/g, " ")}</span>
                    <span className="ml-auto text-slate-500">{log.minutes} min</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <p className="text-xs text-center text-slate-400 pb-4">
          Lynk Health Patient Portal · HIPAA Compliant · Secure
        </p>
      </main>
    </div>
  );
}
