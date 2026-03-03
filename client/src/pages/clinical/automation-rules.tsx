import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import ClinicalLayout from "./layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Plus, Trash2, Zap, Activity, ClipboardList, UserPlus, Bell, ChevronDown, ChevronUp, Clock, X } from "lucide-react";

interface AutomationAction {
  type: "mark_program_eligible" | "create_task" | "create_referral" | "notify";
  programType?: string;
  title?: string;
  description?: string;
  priority?: string;
  daysUntilDue?: number;
  referralType?: string;
  referredTo?: string;
  urgency?: string;
  reason?: string;
  message?: string;
}

interface AutomationRule {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  triggerType: string;
  triggerIcdCodes: string[] | null;
  triggerConditionNames: string[] | null;
  actions: AutomationAction[];
  lastFiredAt: string | null;
  createdAt: string;
}

interface AutomationRuleEvent {
  id: number;
  ruleId: number;
  patientId: number;
  patientName: string | null;
  triggerValue: string | null;
  actionsExecuted: string[] | null;
  createdAt: string;
}

const PROGRAM_OPTIONS = ["CCM", "RPM", "BHI", "PCM", "TCM", "APCM", "RTM"];

const ACTION_ICONS: Record<string, React.ElementType> = {
  mark_program_eligible: UserPlus,
  create_task: ClipboardList,
  create_referral: Activity,
  notify: Bell,
};

const ACTION_LABELS: Record<string, string> = {
  mark_program_eligible: "Flag for Program Enrollment",
  create_task: "Create Task",
  create_referral: "Create Referral",
  notify: "Notification Note",
};

const TEMPLATES: Array<{ name: string; description: string; triggerIcdCodes: string[]; triggerConditionNames: string[]; actions: AutomationAction[] }> = [
  {
    name: "Hypertension → RPM Assessment",
    description: "When hypertension (I10) is added, flag patient as RPM candidate and create an assessment task.",
    triggerIcdCodes: ["I10", "I11", "I12", "I13"],
    triggerConditionNames: ["hypertension", "high blood pressure"],
    actions: [
      { type: "mark_program_eligible", programType: "RPM" },
      { type: "create_task", title: "Assess patient for RPM enrollment", priority: "high", daysUntilDue: 5, description: "Patient has hypertension diagnosis. Evaluate for Remote Patient Monitoring (blood pressure monitoring)." },
    ],
  },
  {
    name: "Obesity → Dietitian Referral",
    description: "When obesity (E66) is added, create a referral to a Registered Dietitian and a follow-up task.",
    triggerIcdCodes: ["E66"],
    triggerConditionNames: ["obesity", "morbid obesity"],
    actions: [
      { type: "create_referral", referralType: "specialist", referredTo: "Registered Dietitian", urgency: "routine", reason: "Obesity diagnosis — nutrition counseling indicated" },
      { type: "create_task", title: "Follow up on dietitian referral", priority: "normal", daysUntilDue: 14, description: "Confirm patient has scheduled appointment with dietitian." },
    ],
  },
  {
    name: "Depression/Anxiety → BHI Assessment",
    description: "When depression or anxiety codes are added, flag patient for Behavioral Health Integration enrollment.",
    triggerIcdCodes: ["F32", "F33", "F41", "F43"],
    triggerConditionNames: ["depression", "anxiety", "major depressive", "generalized anxiety"],
    actions: [
      { type: "mark_program_eligible", programType: "BHI" },
      { type: "create_task", title: "Assess patient for BHI enrollment", priority: "high", daysUntilDue: 7, description: "Patient has behavioral health diagnosis. Evaluate for Behavioral Health Integration program." },
    ],
  },
  {
    name: "Diabetes → CCM + RPM",
    description: "When Type 2 Diabetes is added, flag patient for CCM and RPM, and create an enrollment task.",
    triggerIcdCodes: ["E11", "E10", "E13"],
    triggerConditionNames: ["diabetes", "type 2 diabetes", "type 1 diabetes"],
    actions: [
      { type: "mark_program_eligible", programType: "CCM" },
      { type: "mark_program_eligible", programType: "RPM" },
      { type: "create_task", title: "Assess patient for CCM and RPM enrollment", priority: "high", daysUntilDue: 5, description: "Patient has diabetes diagnosis. Evaluate for Chronic Care Management and Remote Patient Monitoring programs." },
    ],
  },
  {
    name: "Heart Failure → CCM + RPM",
    description: "When heart failure (I50) is added, flag for CCM and RPM and create urgent assessment task.",
    triggerIcdCodes: ["I50"],
    triggerConditionNames: ["heart failure", "congestive heart failure", "CHF"],
    actions: [
      { type: "mark_program_eligible", programType: "CCM" },
      { type: "mark_program_eligible", programType: "RPM" },
      { type: "create_task", title: "Urgent: Assess for CCM and RPM enrollment", priority: "high", daysUntilDue: 3, description: "Patient has heart failure diagnosis. Priority enrollment assessment for CCM and weight/vitals monitoring via RPM." },
    ],
  },
  {
    name: "COPD → CCM Assessment",
    description: "When COPD is added, flag patient as CCM candidate.",
    triggerIcdCodes: ["J44"],
    triggerConditionNames: ["COPD", "chronic obstructive", "emphysema"],
    actions: [
      { type: "mark_program_eligible", programType: "CCM" },
      { type: "create_task", title: "Assess patient for CCM enrollment", priority: "normal", daysUntilDue: 7, description: "Patient has COPD diagnosis. Evaluate for Chronic Care Management program." },
    ],
  },
];

function ActionEditor({ action, onChange, onRemove }: { action: AutomationAction; onChange: (a: AutomationAction) => void; onRemove: () => void }) {
  const Icon = ACTION_ICONS[action.type] || Zap;
  return (
    <div className="border rounded-lg p-3 bg-muted/30 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Icon className="h-4 w-4 text-primary" />
          {ACTION_LABELS[action.type]}
        </div>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onRemove}>
          <X className="h-3 w-3" />
        </Button>
      </div>

      {action.type === "mark_program_eligible" && (
        <div>
          <Label className="text-xs">Program</Label>
          <Select value={action.programType ?? ""} onValueChange={v => onChange({ ...action, programType: v })}>
            <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="Select program" /></SelectTrigger>
            <SelectContent>{PROGRAM_OPTIONS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}

      {action.type === "create_task" && (
        <div className="space-y-2">
          <div>
            <Label className="text-xs">Task Title</Label>
            <Input className="h-8 text-sm" value={action.title ?? ""} onChange={e => onChange({ ...action, title: e.target.value })} placeholder="Task title..." />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Priority</Label>
              <Select value={action.priority ?? "normal"} onValueChange={v => onChange({ ...action, priority: v })}>
                <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Due in (days)</Label>
              <Input className="h-8 text-sm" type="number" min={1} value={action.daysUntilDue ?? ""} onChange={e => onChange({ ...action, daysUntilDue: parseInt(e.target.value) || undefined })} placeholder="7" />
            </div>
          </div>
          <div>
            <Label className="text-xs">Description (optional)</Label>
            <Textarea className="text-sm min-h-[60px]" value={action.description ?? ""} onChange={e => onChange({ ...action, description: e.target.value })} placeholder="Task description..." />
          </div>
        </div>
      )}

      {action.type === "create_referral" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Referral Type</Label>
              <Select value={action.referralType ?? "specialist"} onValueChange={v => onChange({ ...action, referralType: v })}>
                <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="specialist">Specialist</SelectItem>
                  <SelectItem value="imaging">Imaging</SelectItem>
                  <SelectItem value="lab">Lab</SelectItem>
                  <SelectItem value="therapy">Therapy</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Urgency</Label>
              <Select value={action.urgency ?? "routine"} onValueChange={v => onChange({ ...action, urgency: v })}>
                <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="routine">Routine</SelectItem>
                  <SelectItem value="urgent">Urgent</SelectItem>
                  <SelectItem value="stat">STAT</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Refer To (provider / specialty)</Label>
            <Input className="h-8 text-sm" value={action.referredTo ?? ""} onChange={e => onChange({ ...action, referredTo: e.target.value })} placeholder="e.g. Registered Dietitian, Cardiology" />
          </div>
          <div>
            <Label className="text-xs">Reason</Label>
            <Input className="h-8 text-sm" value={action.reason ?? ""} onChange={e => onChange({ ...action, reason: e.target.value })} placeholder="Referral reason..." />
          </div>
        </div>
      )}

      {action.type === "notify" && (
        <div>
          <Label className="text-xs">Notification Message</Label>
          <Textarea className="text-sm min-h-[60px]" value={action.message ?? ""} onChange={e => onChange({ ...action, message: e.target.value })} placeholder="Message logged when this rule fires..." />
        </div>
      )}
    </div>
  );
}

function IcdCodeInput({ codes, onChange }: { codes: string[]; onChange: (codes: string[]) => void }) {
  const [input, setInput] = useState("");
  const add = () => {
    const code = input.trim().toUpperCase();
    if (code && !codes.includes(code)) onChange([...codes, code]);
    setInput("");
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          className="h-8 text-sm font-mono"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder="e.g. E66, I10, F32..."
        />
        <Button size="sm" variant="outline" onClick={add} type="button">Add</Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {codes.map(code => (
          <Badge key={code} variant="secondary" className="font-mono text-xs gap-1">
            {code}
            <button onClick={() => onChange(codes.filter(c => c !== code))} className="ml-1 hover:text-destructive">×</button>
          </Badge>
        ))}
      </div>
    </div>
  );
}

function KeywordInput({ keywords, onChange }: { keywords: string[]; onChange: (kw: string[]) => void }) {
  const [input, setInput] = useState("");
  const add = () => {
    const kw = input.trim().toLowerCase();
    if (kw && !keywords.includes(kw)) onChange([...keywords, kw]);
    setInput("");
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          className="h-8 text-sm"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          placeholder="e.g. obesity, hypertension..."
        />
        <Button size="sm" variant="outline" onClick={add} type="button">Add</Button>
      </div>
      <div className="flex flex-wrap gap-1">
        {keywords.map(kw => (
          <Badge key={kw} variant="outline" className="text-xs gap-1">
            {kw}
            <button onClick={() => onChange(keywords.filter(k => k !== kw))} className="ml-1 hover:text-destructive">×</button>
          </Badge>
        ))}
      </div>
    </div>
  );
}

function RuleCard({ rule, onToggle, onEdit, onDelete }: {
  rule: AutomationRule;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const actions = (rule.actions as AutomationAction[]) ?? [];

  return (
    <Card className={rule.isActive ? "" : "opacity-60"}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className={`mt-0.5 rounded-full p-1.5 ${rule.isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>
              <Zap className="h-4 w-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm">{rule.name}</span>
                <Badge variant={rule.isActive ? "default" : "secondary"} className="text-xs">
                  {rule.isActive ? "Active" : "Disabled"}
                </Badge>
              </div>
              {rule.description && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{rule.description}</p>}
              <div className="flex items-center gap-3 mt-2 flex-wrap">
                {(rule.triggerIcdCodes ?? []).length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-xs text-muted-foreground">ICD:</span>
                    {(rule.triggerIcdCodes ?? []).slice(0, 4).map(c => (
                      <Badge key={c} variant="outline" className="text-xs font-mono px-1 py-0">{c}</Badge>
                    ))}
                    {(rule.triggerIcdCodes ?? []).length > 4 && (
                      <span className="text-xs text-muted-foreground">+{(rule.triggerIcdCodes ?? []).length - 4}</span>
                    )}
                  </div>
                )}
                <span className="text-xs text-muted-foreground">{actions.length} action{actions.length !== 1 ? "s" : ""}</span>
                {rule.lastFiredAt && (
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Last fired {new Date(rule.lastFiredAt).toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Switch checked={rule.isActive} onCheckedChange={onToggle} />
            <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>
            <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {expanded && (
          <div className="mt-3 pt-3 border-t space-y-2">
            {actions.map((a, i) => {
              const Icon = ACTION_ICONS[a.type] || Zap;
              return (
                <div key={i} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Icon className="h-3 w-3 text-primary shrink-0" />
                  {a.type === "mark_program_eligible" && <span>Flag for <strong>{a.programType}</strong> enrollment</span>}
                  {a.type === "create_task" && <span>Create task: <strong>{a.title}</strong> (Priority: {a.priority}{a.daysUntilDue ? `, Due in ${a.daysUntilDue}d` : ""})</span>}
                  {a.type === "create_referral" && <span>Referral to <strong>{a.referredTo}</strong> ({a.urgency})</span>}
                  {a.type === "notify" && <span>Notification: {a.message}</span>}
                </div>
              );
            })}
          </div>
        )}

        <button
          className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? "Hide" : "Show"} actions
        </button>
      </CardContent>
    </Card>
  );
}

const BLANK_RULE = {
  name: "",
  description: "",
  triggerIcdCodes: [] as string[],
  triggerConditionNames: [] as string[],
  actions: [] as AutomationAction[],
  isActive: true,
};

export default function AutomationRules() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AutomationRule | null>(null);
  const [form, setForm] = useState(BLANK_RULE);
  const [activeTab, setActiveTab] = useState("rules");

  const { data: rules = [], isLoading } = useQuery<AutomationRule[]>({
    queryKey: ["/api/clinical/automation-rules"],
  });

  const { data: events = [] } = useQuery<AutomationRuleEvent[]>({
    queryKey: ["/api/clinical/automation-rules/events"],
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof form) => apiRequest("POST", "/api/clinical/automation-rules", data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/clinical/automation-rules"] }); closeDialog(); toast({ title: "Rule created" }); },
    onError: () => toast({ title: "Failed to create rule", variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<typeof form> }) => apiRequest("PUT", `/api/clinical/automation-rules/${id}`, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/clinical/automation-rules"] }); closeDialog(); toast({ title: "Rule updated" }); },
    onError: () => toast({ title: "Failed to update rule", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest("DELETE", `/api/clinical/automation-rules/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["/api/clinical/automation-rules"] }); toast({ title: "Rule deleted" }); },
    onError: () => toast({ title: "Failed to delete rule", variant: "destructive" }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => apiRequest("PUT", `/api/clinical/automation-rules/${id}`, { isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/clinical/automation-rules"] }),
  });

  function openNew() {
    setEditingRule(null);
    setForm(BLANK_RULE);
    setDialogOpen(true);
  }

  function openEdit(rule: AutomationRule) {
    setEditingRule(rule);
    setForm({
      name: rule.name,
      description: rule.description ?? "",
      triggerIcdCodes: rule.triggerIcdCodes ?? [],
      triggerConditionNames: rule.triggerConditionNames ?? [],
      actions: rule.actions ?? [],
      isActive: rule.isActive,
    });
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    setEditingRule(null);
  }

  function applyTemplate(tpl: typeof TEMPLATES[0]) {
    setForm({
      name: tpl.name,
      description: tpl.description,
      triggerIcdCodes: tpl.triggerIcdCodes,
      triggerConditionNames: tpl.triggerConditionNames,
      actions: tpl.actions,
      isActive: true,
    });
    setDialogOpen(true);
  }

  function addAction(type: AutomationAction["type"]) {
    setForm(f => ({ ...f, actions: [...f.actions, { type } as AutomationAction] }));
  }

  function updateAction(i: number, a: AutomationAction) {
    setForm(f => ({ ...f, actions: f.actions.map((x, idx) => idx === i ? a : x) }));
  }

  function removeAction(i: number) {
    setForm(f => ({ ...f, actions: f.actions.filter((_, idx) => idx !== i) }));
  }

  function submit() {
    if (!form.name.trim()) { toast({ title: "Rule name is required", variant: "destructive" }); return; }
    if (form.triggerIcdCodes.length === 0 && form.triggerConditionNames.length === 0) {
      toast({ title: "Add at least one ICD code or condition keyword", variant: "destructive" }); return;
    }
    if (form.actions.length === 0) { toast({ title: "Add at least one action", variant: "destructive" }); return; }
    if (editingRule) {
      updateMutation.mutate({ id: editingRule.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <ClinicalLayout>
      <div className="p-6 max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Zap className="h-6 w-6 text-primary" /> Clinical Automation</h1>
            <p className="text-muted-foreground text-sm mt-1">Define rules that automatically trigger actions when diagnoses are added to a patient's chart.</p>
          </div>
          <Button onClick={openNew} className="gap-2"><Plus className="h-4 w-4" /> New Rule</Button>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="mb-6">
            <TabsTrigger value="rules">Active Rules ({rules.length})</TabsTrigger>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="events">Activity Log ({events.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="rules">
            {isLoading ? (
              <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-24 rounded-lg bg-muted animate-pulse" />)}</div>
            ) : rules.length === 0 ? (
              <Card>
                <CardContent className="py-16 flex flex-col items-center text-center gap-3">
                  <Zap className="h-10 w-10 text-muted-foreground" />
                  <div>
                    <p className="font-medium">No automation rules yet</p>
                    <p className="text-sm text-muted-foreground">Create a rule or pick a template to get started.</p>
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={openNew} className="gap-2"><Plus className="h-4 w-4" /> New Rule</Button>
                    <Button variant="outline" onClick={() => setActiveTab("templates")}>Browse Templates</Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {rules.map(rule => (
                  <RuleCard
                    key={rule.id}
                    rule={rule}
                    onToggle={() => toggleMutation.mutate({ id: rule.id, isActive: !rule.isActive })}
                    onEdit={() => openEdit(rule)}
                    onDelete={() => { if (confirm(`Delete rule "${rule.name}"?`)) deleteMutation.mutate(rule.id); }}
                  />
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="templates">
            <div className="grid gap-4 md:grid-cols-2">
              {TEMPLATES.map(tpl => (
                <Card key={tpl.name} className="hover:shadow-md transition-shadow">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Zap className="h-4 w-4 text-primary" />
                      {tpl.name}
                    </CardTitle>
                    <CardDescription className="text-xs">{tpl.description}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-1 mb-3">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-xs text-muted-foreground">ICD-10:</span>
                        {tpl.triggerIcdCodes.map(c => <Badge key={c} variant="outline" className="text-xs font-mono px-1">{c}*</Badge>)}
                      </div>
                      <div className="space-y-0.5">
                        {tpl.actions.map((a, i) => {
                          const Icon = ACTION_ICONS[a.type] || Zap;
                          return (
                            <div key={i} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Icon className="h-3 w-3 text-primary" />
                              {a.type === "mark_program_eligible" && <span>Flag for {a.programType}</span>}
                              {a.type === "create_task" && <span>Task: {a.title}</span>}
                              {a.type === "create_referral" && <span>Referral to {a.referredTo}</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <Button size="sm" className="w-full gap-2" onClick={() => applyTemplate(tpl)}>
                      <Plus className="h-3 w-3" /> Use Template
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="events">
            {events.length === 0 ? (
              <Card>
                <CardContent className="py-12 flex flex-col items-center text-center gap-2">
                  <Activity className="h-8 w-8 text-muted-foreground" />
                  <p className="font-medium">No automation events yet</p>
                  <p className="text-sm text-muted-foreground">Events will appear here when rules fire automatically as diagnoses are added.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-2">
                {events.map(ev => {
                  const rule = rules.find(r => r.id === ev.ruleId);
                  const actions = (ev.actionsExecuted as string[] | null) ?? [];
                  return (
                    <Card key={ev.id}>
                      <CardContent className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge variant="default" className="text-xs">{ev.triggerValue}</Badge>
                              <span className="text-sm font-medium">{ev.patientName ?? `Patient #${ev.patientId}`}</span>
                              <span className="text-xs text-muted-foreground">triggered <em>{rule?.name ?? `Rule #${ev.ruleId}`}</em></span>
                            </div>
                            {actions.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {actions.map((a, i) => <Badge key={i} variant="outline" className="text-xs">{a}</Badge>)}
                              </div>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {new Date(ev.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRule ? "Edit Rule" : "Create Automation Rule"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4">
              <div>
                <Label>Rule Name <span className="text-destructive">*</span></Label>
                <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Hypertension → RPM Assessment" />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Briefly describe what this rule does..." className="min-h-[60px]" />
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <Label className="text-sm font-semibold">Trigger: When diagnosis is added matching...</Label>
                <p className="text-xs text-muted-foreground">The rule fires when any ICD-10 code starts with one of these prefixes, OR the condition name contains a keyword.</p>
              </div>
              <div>
                <Label className="text-xs">ICD-10 Code Prefixes (press Enter or click Add)</Label>
                <IcdCodeInput codes={form.triggerIcdCodes} onChange={codes => setForm(f => ({ ...f, triggerIcdCodes: codes }))} />
              </div>
              <div>
                <Label className="text-xs">Condition Name Keywords (optional — fuzzy match)</Label>
                <KeywordInput keywords={form.triggerConditionNames} onChange={kw => setForm(f => ({ ...f, triggerConditionNames: kw }))} />
              </div>
            </div>

            <div className="space-y-3">
              <Label className="text-sm font-semibold">Actions (executed when rule fires)</Label>
              {form.actions.map((action, i) => (
                <ActionEditor key={i} action={action} onChange={a => updateAction(i, a)} onRemove={() => removeAction(i)} />
              ))}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" className="gap-1" onClick={() => addAction("mark_program_eligible")} type="button">
                  <UserPlus className="h-3 w-3" /> Flag for Program
                </Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => addAction("create_task")} type="button">
                  <ClipboardList className="h-3 w-3" /> Create Task
                </Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => addAction("create_referral")} type="button">
                  <Activity className="h-3 w-3" /> Create Referral
                </Button>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => addAction("notify")} type="button">
                  <Bell className="h-3 w-3" /> Notification Note
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <Switch checked={form.isActive} onCheckedChange={v => setForm(f => ({ ...f, isActive: v }))} />
              <Label>{form.isActive ? "Rule is active — will fire automatically" : "Rule is disabled"}</Label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeDialog}>Cancel</Button>
            <Button onClick={submit} disabled={isPending}>{isPending ? "Saving..." : editingRule ? "Save Changes" : "Create Rule"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ClinicalLayout>
  );
}
