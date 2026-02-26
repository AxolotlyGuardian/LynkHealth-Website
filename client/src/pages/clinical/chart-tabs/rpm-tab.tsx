import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import { Plus, Edit, Trash2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { RpmThresholdConfig } from "@shared/schema";

interface RpmFormData {
  metric: string;
  highValue1?: number;
  lowValue1?: number;
  highValue2?: number;
  lowValue2?: number;
  isActive: boolean;
  notifyCareManager: boolean;
}

export function RpmTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<RpmThresholdConfig | null>(null);
  const { data: configs = [], isLoading } = useQuery<RpmThresholdConfig[]>({
    queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/rpm-thresholds`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: RpmFormData) => adminFetch(`/api/clinical/patients/${id}/rpm-thresholds`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`] }); setAddOpen(false); toast({ title: "Threshold added" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: RpmFormData) => adminFetch(`/api/clinical/rpm-thresholds/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`] }); setEditItem(null); toast({ title: "Threshold updated" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (cfgId: number) => adminFetch(`/api/clinical/rpm-thresholds/${cfgId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`] }); toast({ title: "Threshold deleted" }); } });

  const rpmForm = (onSubmit: (d: RpmFormData) => void, defaults?: Partial<RpmThresholdConfig>) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); const raw = Object.fromEntries(fd) as Record<string, string>; const data: RpmFormData = { metric: raw.metric, isActive: raw.isActive === "true", notifyCareManager: raw.notifyCareManager === "true" }; ['highValue1','lowValue1','highValue2','lowValue2'].forEach(k => { const v = raw[k]; if (v) (data as Record<string, unknown>)[k] = parseFloat(v); }); onSubmit(data); }} className="grid grid-cols-2 gap-3">
      <select name="metric" defaultValue={defaults?.metric || "blood_pressure"} className="border rounded px-3 py-2 text-sm col-span-2" aria-label="Metric">
        <option value="blood_pressure">Blood Pressure</option><option value="heart_rate">Heart Rate</option><option value="blood_glucose">Blood Glucose</option><option value="oxygen_saturation">SpO2</option><option value="weight">Weight</option><option value="respiratory_rate">Respiratory Rate</option><option value="temperature">Temperature</option>
      </select>
      <Input name="highValue1" type="number" step="0.1" placeholder="High threshold (systolic)" defaultValue={defaults?.highValue1 ?? ""} />
      <Input name="lowValue1" type="number" step="0.1" placeholder="Low threshold (systolic)" defaultValue={defaults?.lowValue1 ?? ""} />
      <Input name="highValue2" type="number" step="0.1" placeholder="High threshold 2 (diastolic)" defaultValue={defaults?.highValue2 ?? ""} />
      <Input name="lowValue2" type="number" step="0.1" placeholder="Low threshold 2 (diastolic)" defaultValue={defaults?.lowValue2 ?? ""} />
      <select name="isActive" defaultValue={String(defaults?.isActive ?? true)} className="border rounded px-3 py-2 text-sm" aria-label="Active"><option value="true">Active</option><option value="false">Inactive</option></select>
      <select name="notifyCareManager" defaultValue={String(defaults?.notifyCareManager ?? true)} className="border rounded px-3 py-2 text-sm" aria-label="Notify"><option value="true">Notify Care Manager</option><option value="false">No Notification</option></select>
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">RPM Threshold Configuration</CardTitle>
        <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add Threshold</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add RPM Threshold</DialogTitle></DialogHeader>{rpmForm((d) => addMut.mutate(d))}</DialogContent></Dialog>
      </CardHeader>
      <CardContent>
        {configs.length === 0 ? <p className="text-sm text-slate-400">No RPM thresholds configured. Add thresholds to monitor vital signs.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500 border-b"><th className="pb-2 font-medium">Metric</th><th className="pb-2 font-medium">High</th><th className="pb-2 font-medium">Low</th><th className="pb-2 font-medium">Active</th><th className="pb-2 font-medium">Notify</th><th className="pb-2 font-medium w-20"></th></tr></thead>
            <tbody>{configs.map((c) => (<tr key={c.id} className="border-b border-slate-50"><td className="py-2 capitalize">{c.metric.replace(/_/g, " ")}</td><td className="py-2 text-slate-600">{c.highValue1 != null ? `${c.highValue1}${c.highValue2 != null ? `/${c.highValue2}` : ""}` : "—"}</td><td className="py-2 text-slate-600">{c.lowValue1 != null ? `${c.lowValue1}${c.lowValue2 != null ? `/${c.lowValue2}` : ""}` : "—"}</td><td className="py-2">{c.isActive ? <Badge className="bg-green-100 text-green-700 text-xs">Active</Badge> : <Badge variant="outline" className="text-xs">Off</Badge>}</td><td className="py-2">{c.notifyCareManager ? "Yes" : "No"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(c)} className="text-blue-500 hover:text-blue-700" aria-label="Edit threshold"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this threshold?")) deleteMut.mutate(c.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete threshold"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit RPM Threshold</DialogTitle></DialogHeader>{rpmForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}
