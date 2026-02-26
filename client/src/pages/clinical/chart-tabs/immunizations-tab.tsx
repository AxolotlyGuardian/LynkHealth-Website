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
import type { PatientImmunization } from "@shared/schema";

type ImmunizationFormData = Record<string, string>;

export function ImmunizationsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientImmunization | null>(null);
  const { data: immunizations = [], isLoading } = useQuery<PatientImmunization[]>({
    queryKey: [`/api/clinical/patients/${id}/immunizations`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/immunizations`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: ImmunizationFormData) => adminFetch(`/api/clinical/patients/${id}/immunizations`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/immunizations`] }); setAddOpen(false); toast({ title: "Immunization added" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: ImmunizationFormData) => adminFetch(`/api/clinical/immunizations/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/immunizations`] }); setEditItem(null); toast({ title: "Immunization updated" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (immId: number) => adminFetch(`/api/clinical/immunizations/${immId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/immunizations`] }); toast({ title: "Immunization deleted" }); } });

  const immForm = (onSubmit: (d: ImmunizationFormData) => void, defaults?: Partial<PatientImmunization>) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd) as ImmunizationFormData); }} className="grid grid-cols-2 gap-3">
      <Input name="name" placeholder="Vaccine name *" required defaultValue={defaults?.name} className="col-span-2" />
      <Input name="date" type="date" placeholder="Date administered" defaultValue={defaults?.date ?? ""} />
      <select name="status" defaultValue={defaults?.status || "completed"} className="border rounded px-3 py-2 text-sm"><option value="completed">Completed</option><option value="not-done">Not Done</option><option value="entered-in-error">Entered in Error</option></select>
      <Input name="site" placeholder="Site (e.g., Left arm)" defaultValue={defaults?.site ?? ""} />
      <Input name="route" placeholder="Route (e.g., IM)" defaultValue={defaults?.route ?? ""} />
      <Input name="doseQuantity" placeholder="Dose quantity" defaultValue={defaults?.doseQuantity ?? ""} />
      <Input name="performer" placeholder="Performer" defaultValue={defaults?.performer ?? ""} />
      <Input name="lotNumber" placeholder="Lot number" defaultValue={defaults?.lotNumber ?? ""} />
      <Input name="expirationDate" type="date" placeholder="Expiration date" defaultValue={defaults?.expirationDate ?? ""} />
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">Immunizations</CardTitle>
        <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Immunization</DialogTitle></DialogHeader>{immForm((d) => addMut.mutate(d))}</DialogContent></Dialog>
      </CardHeader>
      <CardContent>
        {immunizations.length === 0 ? <p className="text-sm text-slate-400">No immunizations recorded.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500 border-b"><th className="pb-2 font-medium">Vaccine</th><th className="pb-2 font-medium">Date</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Site/Route</th><th className="pb-2 font-medium">Lot #</th><th className="pb-2 font-medium w-20"></th></tr></thead>
            <tbody>{immunizations.map((im) => (<tr key={im.id} className="border-b border-slate-50"><td className="py-2">{im.name}</td><td className="py-2 text-slate-500">{im.date || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{im.status}</Badge></td><td className="py-2 text-slate-500">{[im.site, im.route].filter(Boolean).join(" / ") || "—"}</td><td className="py-2 text-slate-500">{im.lotNumber || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(im)} className="text-blue-500 hover:text-blue-700" aria-label="Edit immunization"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this immunization?")) deleteMut.mutate(im.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete immunization"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Immunization</DialogTitle></DialogHeader>{immForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}
