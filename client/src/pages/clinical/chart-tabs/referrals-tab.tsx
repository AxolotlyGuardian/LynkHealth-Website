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
import type { ClinicalReferral } from "@shared/schema";

type ReferralFormData = Record<string, string>;

export function ReferralsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<ClinicalReferral | null>(null);
  const { data: referrals = [], isLoading } = useQuery<ClinicalReferral[]>({
    queryKey: [`/api/clinical/patients/${id}/referrals`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/referrals`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: ReferralFormData) => adminFetch(`/api/clinical/patients/${id}/referrals`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/referrals`] }); setAddOpen(false); toast({ title: "Referral created" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: ReferralFormData) => adminFetch(`/api/clinical/referrals/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/referrals`] }); setEditItem(null); toast({ title: "Referral updated" }); }, onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (refId: number) => adminFetch(`/api/clinical/referrals/${refId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/referrals`] }); toast({ title: "Referral deleted" }); } });

  const refForm = (onSubmit: (d: ReferralFormData) => void, defaults?: Partial<ClinicalReferral>) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd) as ReferralFormData); }} className="grid grid-cols-2 gap-3">
      <select name="referralType" defaultValue={defaults?.referralType || "specialist"} className="border rounded px-3 py-2 text-sm" aria-label="Referral type"><option value="specialist">Specialist</option><option value="imaging">Imaging</option><option value="lab">Lab</option><option value="therapy">Therapy</option><option value="other">Other</option></select>
      <select name="urgency" defaultValue={defaults?.urgency || "routine"} className="border rounded px-3 py-2 text-sm" aria-label="Urgency"><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="stat">STAT</option></select>
      <Input name="referredTo" placeholder="Referred to (provider/facility) *" required defaultValue={defaults?.referredTo ?? ""} className="col-span-2" />
      <Input name="referredBy" placeholder="Referred by" defaultValue={defaults?.referredBy ?? ""} />
      <select name="status" defaultValue={defaults?.status || "pending"} className="border rounded px-3 py-2 text-sm" aria-label="Status"><option value="pending">Pending</option><option value="sent">Sent</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
      <Textarea name="reason" placeholder="Reason for referral *" required defaultValue={defaults?.reason ?? ""} className="col-span-2" />
      <Input name="scheduledDate" type="date" placeholder="Scheduled date" defaultValue={defaults?.scheduledDate ?? ""} />
      <Input name="completedDate" type="date" placeholder="Completed date" defaultValue={defaults?.completedDate ?? ""} />
      <Textarea name="notes" placeholder="Notes" defaultValue={defaults?.notes ?? ""} className="col-span-2" />
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  const urgencyColor = (u: string) => u === "stat" ? "bg-red-100 text-red-700" : u === "urgent" ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-600";
  const statusColor = (s: string) => s === "completed" ? "bg-green-100 text-green-700" : s === "cancelled" ? "bg-red-100 text-red-700" : s === "scheduled" ? "bg-blue-100 text-blue-700" : "bg-amber-100 text-amber-700";

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">Referrals</CardTitle>
        <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Create Referral</DialogTitle></DialogHeader>{refForm((d) => addMut.mutate(d))}</DialogContent></Dialog>
      </CardHeader>
      <CardContent>
        {referrals.length === 0 ? <p className="text-sm text-slate-400">No referrals on record.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500 border-b"><th className="pb-2 font-medium">Type</th><th className="pb-2 font-medium">Referred To</th><th className="pb-2 font-medium">Urgency</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Date</th><th className="pb-2 font-medium w-20"></th></tr></thead>
            <tbody>{referrals.map((r) => (<tr key={r.id} className="border-b border-slate-50"><td className="py-2 capitalize">{r.referralType}</td><td className="py-2">{r.referredTo}</td><td className="py-2"><Badge className={`text-xs ${urgencyColor(r.urgency)}`}>{r.urgency}</Badge></td><td className="py-2"><Badge className={`text-xs ${statusColor(r.status)}`}>{r.status}</Badge></td><td className="py-2 text-slate-500">{r.scheduledDate || r.completedDate || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(r)} className="text-blue-500 hover:text-blue-700" aria-label="Edit referral"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this referral?")) deleteMut.mutate(r.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete referral"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Referral</DialogTitle></DialogHeader>{refForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}
