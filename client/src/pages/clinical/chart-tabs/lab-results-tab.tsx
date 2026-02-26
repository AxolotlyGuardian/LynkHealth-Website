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
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { PatientLabResult } from "@shared/schema";

type LabFormData = Record<string, string>;

export function LabResultsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientLabResult | null>(null);
  const { data: labs = [], isLoading } = useQuery<PatientLabResult[]>({
    queryKey: [`/api/clinical/patients/${id}/lab-results`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/lab-results`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: LabFormData) => adminFetch(`/api/clinical/patients/${id}/lab-results`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/lab-results`] }); setAddOpen(false); toast({ title: "Lab result added" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: LabFormData) => adminFetch(`/api/clinical/lab-results/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/lab-results`] }); setEditItem(null); toast({ title: "Lab result updated" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (labId: number) => adminFetch(`/api/clinical/lab-results/${labId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/lab-results`] }); toast({ title: "Lab result deleted" }); } });

  const labForm = (onSubmit: (d: LabFormData) => void, defaults?: Partial<PatientLabResult>) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd) as LabFormData); }} className="grid grid-cols-2 gap-3">
      <Input name="name" placeholder="Test name *" required defaultValue={defaults?.name} className="col-span-2" />
      <Input name="code" placeholder="LOINC/lab code" defaultValue={defaults?.code ?? ""} />
      <select name="status" defaultValue={defaults?.status || "final"} className="border rounded px-3 py-2 text-sm"><option value="final">Final</option><option value="preliminary">Preliminary</option><option value="cancelled">Cancelled</option><option value="entered-in-error">Entered in Error</option></select>
      <Input name="date" type="date" placeholder="Result date" defaultValue={defaults?.date ?? ""} />
      <Input name="category" placeholder="Category (e.g., Chemistry)" defaultValue={defaults?.category ?? ""} />
      <Input name="performer" placeholder="Performing lab" defaultValue={defaults?.performer ?? ""} />
      <Textarea name="conclusion" placeholder="Conclusion / interpretation" defaultValue={defaults?.conclusion ?? ""} className="col-span-2" />
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">Lab Results</CardTitle>
        <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Lab Result</DialogTitle></DialogHeader>{labForm((d) => addMut.mutate(d))}</DialogContent></Dialog>
      </CardHeader>
      <CardContent>
        {labs.length === 0 ? <p className="text-sm text-slate-400">No lab results recorded.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500 border-b"><th className="pb-2 font-medium">Test</th><th className="pb-2 font-medium">Code</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Date</th><th className="pb-2 font-medium">Conclusion</th><th className="pb-2 font-medium w-20"></th></tr></thead>
            <tbody>{labs.map((l) => (<tr key={l.id} className="border-b border-slate-50"><td className="py-2">{l.name}</td><td className="py-2 text-slate-500">{l.code || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{l.status}</Badge></td><td className="py-2 text-slate-500">{l.date || "—"}</td><td className="py-2 text-slate-500 max-w-40 truncate">{l.conclusion || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(l)} className="text-blue-500 hover:text-blue-700" aria-label="Edit lab result"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this lab result?")) deleteMut.mutate(l.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete lab result"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Lab Result</DialogTitle></DialogHeader>{labForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}
