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
import type { PatientProcedure } from "@shared/schema";

type ProcedureFormData = Record<string, string>;

export function ProceduresTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientProcedure | null>(null);
  const { data: procedures = [], isLoading } = useQuery<PatientProcedure[]>({
    queryKey: [`/api/clinical/patients/${id}/procedures`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/procedures`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: ProcedureFormData) => adminFetch(`/api/clinical/patients/${id}/procedures`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/procedures`] }); setAddOpen(false); toast({ title: "Procedure added" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: ProcedureFormData) => adminFetch(`/api/clinical/procedures/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/procedures`] }); setEditItem(null); toast({ title: "Procedure updated" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (procId: number) => adminFetch(`/api/clinical/procedures/${procId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/procedures`] }); toast({ title: "Procedure deleted" }); } });

  const procForm = (onSubmit: (d: ProcedureFormData) => void, defaults?: Partial<PatientProcedure>) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd) as ProcedureFormData); }} className="grid grid-cols-2 gap-3">
      <Input name="description" placeholder="Description *" required defaultValue={defaults?.description} className="col-span-2" />
      <Input name="procedureCode" placeholder="Procedure code" defaultValue={defaults?.procedureCode ?? ""} />
      <Input name="codeSystem" placeholder="Code system (CPT, HCPCS)" defaultValue={defaults?.codeSystem ?? ""} />
      <select name="status" defaultValue={defaults?.status || "completed"} className="border rounded px-3 py-2 text-sm"><option value="completed">Completed</option><option value="in-progress">In Progress</option><option value="preparation">Preparation</option></select>
      <Input name="performedDate" type="date" placeholder="Date performed" defaultValue={defaults?.performedDate ?? ""} />
      <Input name="performer" placeholder="Performer" defaultValue={defaults?.performer ?? ""} />
      <Input name="category" placeholder="Category" defaultValue={defaults?.category ?? ""} />
      <Textarea name="notes" placeholder="Notes" defaultValue={defaults?.notes ?? ""} className="col-span-2" />
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">Procedures</CardTitle>
        <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Procedure</DialogTitle></DialogHeader>{procForm((d) => addMut.mutate(d))}</DialogContent></Dialog>
      </CardHeader>
      <CardContent>
        {procedures.length === 0 ? <p className="text-sm text-slate-400">No procedures recorded.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500 border-b"><th className="pb-2 font-medium">Description</th><th className="pb-2 font-medium">Code</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Date</th><th className="pb-2 font-medium">Performer</th><th className="pb-2 font-medium w-20"></th></tr></thead>
            <tbody>{procedures.map((p) => (<tr key={p.id} className="border-b border-slate-50"><td className="py-2">{p.description}</td><td className="py-2 text-slate-500">{p.procedureCode || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{p.status}</Badge></td><td className="py-2 text-slate-500">{p.performedDate || "—"}</td><td className="py-2 text-slate-500">{p.performer || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(p)} className="text-blue-500 hover:text-blue-700" aria-label="Edit procedure"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this procedure?")) deleteMut.mutate(p.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete procedure"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Procedure</DialogTitle></DialogHeader>{procForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}
