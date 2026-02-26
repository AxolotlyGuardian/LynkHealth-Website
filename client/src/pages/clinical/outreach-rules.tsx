import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { queryClient } from "@/lib/queryClient";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Plus, Trash2, Play, Zap, ToggleLeft, ToggleRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { OutreachRule } from "@shared/schema";

interface EvaluateResult {
  tasksCreated: number;
  patientsMatched: number;
  results: { ruleId: number; ruleName: string; patientsMatched: number; tasksCreated: number }[];
}

const BLANK_FORM = {
  name: "",
  description: "",
  conditionEngagementBelow: "",
  conditionDaysSinceContact: "",
  conditionRiskLevel: "",
  taskTitle: "",
  taskPriority: "normal",
  taskDueDays: "3",
};

export default function OutreachRules() {
  const { toast } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ ...BLANK_FORM });
  const [evalResult, setEvalResult] = useState<EvaluateResult | null>(null);

  const { data: rules = [], isLoading } = useQuery<OutreachRule[]>({
    queryKey: ["/api/clinical/outreach-rules"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/outreach-rules");
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
  });

  const createMut = useMutation({
    mutationFn: async () => {
      const payload: Record<string, string | number | boolean | null> = {
        name: form.name,
        description: form.description || null,
        taskTitle: form.taskTitle,
        taskPriority: form.taskPriority,
        taskDueDays: parseInt(form.taskDueDays) || 3,
        isActive: true,
      };
      if (form.conditionEngagementBelow) payload.conditionEngagementBelow = parseInt(form.conditionEngagementBelow);
      if (form.conditionDaysSinceContact) payload.conditionDaysSinceContact = parseInt(form.conditionDaysSinceContact);
      if (form.conditionRiskLevel) payload.conditionRiskLevel = form.conditionRiskLevel;

      const res = await adminFetch("/api/clinical/outreach-rules", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/outreach-rules"] });
      toast({ title: "Rule created" });
      setShowForm(false);
      setForm({ ...BLANK_FORM });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const toggleMut = useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      const res = await adminFetch(`/api/clinical/outreach-rules/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/clinical/outreach-rules"] }),
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: number) => {
      const res = await adminFetch(`/api/clinical/outreach-rules/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/outreach-rules"] });
      toast({ title: "Rule deleted" });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const evaluateMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch("/api/clinical/outreach-rules/evaluate", { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json() as Promise<EvaluateResult>;
    },
    onSuccess: (data) => {
      setEvalResult(data);
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/outreach-rules"] });
      toast({ title: `Evaluation complete — ${data.tasksCreated} task(s) created` });
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const activeCount = rules.filter(r => r.isActive).length;

  function ruleConditionSummary(rule: OutreachRule) {
    const parts: string[] = [];
    if (rule.conditionEngagementBelow != null) parts.push(`Engagement < ${rule.conditionEngagementBelow}`);
    if (rule.conditionDaysSinceContact != null) parts.push(`No contact > ${rule.conditionDaysSinceContact}d`);
    if (rule.conditionRiskLevel) parts.push(`Risk = ${rule.conditionRiskLevel}`);
    return parts.length ? parts.join(" AND ") : "No conditions (matches all active patients)";
  }

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Zap className="w-6 h-6 text-amber-500" />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Outreach Rules Engine</h1>
            <p className="text-sm text-slate-500">Automatically create outreach tasks for patients who meet defined criteria</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={() => evaluateMut.mutate()}
            disabled={evaluateMut.isPending || activeCount === 0}
            className="gap-1.5 bg-amber-500 hover:bg-amber-600 text-white"
          >
            <Play className="w-4 h-4" />
            {evaluateMut.isPending ? "Evaluating..." : `Run ${activeCount} Active Rule${activeCount !== 1 ? "s" : ""}`}
          </Button>
          <Button onClick={() => setShowForm(true)} className="gap-1.5" variant="outline">
            <Plus className="w-4 h-4" /> New Rule
          </Button>
        </div>
      </div>

      {/* Evaluation result */}
      {evalResult && (
        <Card className="border-green-200 bg-green-50">
          <CardContent className="p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-green-600 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-green-800">
                  Evaluation complete — {evalResult.tasksCreated} task(s) created for {evalResult.patientsMatched} patient(s)
                </p>
                {evalResult.results.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {evalResult.results.map(r => (
                      <p key={r.ruleId} className="text-xs text-green-700">
                        <span className="font-medium">"{r.ruleName}"</span>: matched {r.patientsMatched} patient(s), created {r.tasksCreated} task(s)
                      </p>
                    ))}
                  </div>
                )}
              </div>
              <Button size="sm" variant="ghost" onClick={() => setEvalResult(null)} className="text-green-600 h-6 text-xs">Dismiss</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Create form */}
      {showForm && (
        <Card className="border-blue-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">New Outreach Rule</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Rule Name *</label>
                <Input placeholder="e.g., Low Engagement Follow-up" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Description</label>
                <Input placeholder="Optional description..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-700 mb-2">Conditions (all must be met)</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Engagement Score below</label>
                  <Input type="number" min={1} max={10} placeholder="e.g., 4" value={form.conditionEngagementBelow} onChange={e => setForm(f => ({ ...f, conditionEngagementBelow: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Days since last contact ≥</label>
                  <Input type="number" min={1} placeholder="e.g., 30" value={form.conditionDaysSinceContact} onChange={e => setForm(f => ({ ...f, conditionDaysSinceContact: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Risk level</label>
                  <Select value={form.conditionRiskLevel || "any"} onValueChange={v => setForm(f => ({ ...f, conditionRiskLevel: v === "any" ? "" : v }))}>
                    <SelectTrigger><SelectValue placeholder="Any risk level" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Any</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="low">Low</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {!form.conditionEngagementBelow && !form.conditionDaysSinceContact && !form.conditionRiskLevel && (
                <p className="text-xs text-amber-600 mt-1 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> No conditions set — this rule will match all active patients.</p>
              )}
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-700 mb-2">Task to Create</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-1">
                  <label className="text-xs text-slate-500 block mb-1">Task Title *</label>
                  <Input placeholder="e.g., Outreach Call Required" value={form.taskTitle} onChange={e => setForm(f => ({ ...f, taskTitle: e.target.value }))} />
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Priority</label>
                  <Select value={form.taskPriority} onValueChange={v => setForm(f => ({ ...f, taskPriority: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-1">Due in (days)</label>
                  <Input type="number" min={1} max={30} value={form.taskDueDays} onChange={e => setForm(f => ({ ...f, taskDueDays: e.target.value }))} />
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <Button onClick={() => createMut.mutate()} disabled={createMut.isPending || !form.name || !form.taskTitle} className="gap-1">
                {createMut.isPending ? "Creating..." : "Create Rule"}
              </Button>
              <Button variant="outline" onClick={() => { setShowForm(false); setForm({ ...BLANK_FORM }); }}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rules list */}
      {isLoading ? (
        <div className="p-6 text-slate-400 text-sm animate-pulse">Loading rules...</div>
      ) : rules.length === 0 ? (
        <Card className="border-dashed border-amber-200 bg-amber-50">
          <CardContent className="p-8 text-center">
            <Zap className="w-10 h-10 text-amber-300 mx-auto mb-3" />
            <p className="text-base font-medium text-amber-700">No Outreach Rules Defined</p>
            <p className="text-sm text-amber-500 mt-1">
              Create a rule to automatically generate outreach tasks when patients meet certain conditions.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rules.map(rule => (
            <Card key={rule.id} className={rule.isActive ? "" : "opacity-60"}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-sm font-semibold text-slate-900">{rule.name}</h3>
                      <Badge className={rule.isActive ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}>
                        {rule.isActive ? "Active" : "Inactive"}
                      </Badge>
                      <Badge variant="outline" className="text-xs">{rule.taskPriority} priority</Badge>
                    </div>
                    {rule.description && <p className="text-xs text-slate-500 mb-1.5">{rule.description}</p>}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span><span className="font-medium text-slate-600">Condition:</span> {ruleConditionSummary(rule)}</span>
                      <span><span className="font-medium text-slate-600">Creates task:</span> "{rule.taskTitle}" due in {rule.taskDueDays}d</span>
                      {rule.lastEvaluatedAt && (
                        <span><span className="font-medium text-slate-600">Last run:</span> {new Date(rule.lastEvaluatedAt).toLocaleString()}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => toggleMut.mutate({ id: rule.id, isActive: !rule.isActive })}
                      className="text-slate-500 hover:text-slate-700 h-8 px-2"
                    >
                      {rule.isActive ? <ToggleRight className="w-5 h-5 text-green-500" /> : <ToggleLeft className="w-5 h-5" />}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => deleteMut.mutate(rule.id)}
                      className="text-red-400 hover:text-red-600 h-8 px-2"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
