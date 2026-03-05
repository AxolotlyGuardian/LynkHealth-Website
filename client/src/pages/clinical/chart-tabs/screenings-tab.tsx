import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import { Plus, Edit, Trash2, ClipboardCheck, AlertCircle, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { PatientScreening } from "@shared/schema";

type ScreeningFormData = Record<string, string>;

export function ScreeningsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientScreening | null>(null);

  const { data: screenings = [], isLoading } = useQuery<PatientScreening[]>({
    queryKey: [`/api/clinical/patients/${id}/screenings`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/screenings`).then(r => r.json()),
  });

  const addMut = useMutation({
    mutationFn: (data: ScreeningFormData) => adminFetch(`/api/clinical/patients/${id}/screenings`, { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/screenings`] }); setAddOpen(false); toast({ title: "Screening added" }); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" })
  });

  const editMut = useMutation({
    mutationFn: (data: ScreeningFormData) => adminFetch(`/api/clinical/screenings/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/screenings`] }); setEditItem(null); toast({ title: "Screening updated" }); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" })
  });

  const deleteMut = useMutation({
    mutationFn: (scrId: number) => adminFetch(`/api/clinical/screenings/${scrId}`, { method: 'DELETE' }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/screenings`] }); toast({ title: "Screening removed" }); }
  });

  const pending = screenings.filter(s => s.status === "pending");
  const completed = screenings.filter(s => s.status !== "pending");

  const statusBadge = (status: string) => {
    if (status === "pending") return <Badge className="text-xs bg-amber-100 text-amber-800 border-amber-300 border">Pending</Badge>;
    if (status === "completed") return <Badge className="text-xs bg-green-100 text-green-800 border-green-300 border">Completed</Badge>;
    return <Badge variant="outline" className="text-xs">{status}</Badge>;
  };

  const scrForm = (onSubmit: (d: ScreeningFormData) => void, defaults?: Partial<PatientScreening>) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd) as ScreeningFormData); }} className="grid grid-cols-2 gap-3">
      <Input name="name" placeholder="Screening name *" required defaultValue={defaults?.name} className="col-span-2" />
      <Input name="date" type="date" placeholder="Date" defaultValue={defaults?.date ?? ""} />
      <select name="status" defaultValue={defaults?.status || "completed"} className="border rounded px-3 py-2 text-sm">
        <option value="pending">Pending</option>
        <option value="completed">Completed</option>
        <option value="amended">Amended</option>
        <option value="entered-in-error">Entered in Error</option>
      </select>
      <Input name="score" placeholder="Score" defaultValue={defaults?.score ?? ""} />
      <Input name="performer" placeholder="Performer" defaultValue={defaults?.performer ?? ""} />
      <Textarea name="interpretation" placeholder="Interpretation / notes" defaultValue={defaults?.interpretation ?? ""} className="col-span-2" />
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;

  return (
    <div className="space-y-4">

      {/* Assessments Needed — Pending screenings flagged by automation rules */}
      {pending.length > 0 && (
        <Card className="border-amber-200 bg-amber-50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-amber-800">
              <AlertCircle className="w-4 h-4 text-amber-600" />
              Assessments Needed
              <Badge className="bg-amber-200 text-amber-900 text-xs ml-1">{pending.length}</Badge>
            </CardTitle>
            <p className="text-xs text-amber-700 mt-0.5">These screenings were auto-flagged by a clinical rule when a diagnosis was entered. Click "Document" to record results.</p>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {pending.map(s => (
                <div key={s.id} className="flex items-center justify-between p-2.5 bg-white rounded-lg border border-amber-200">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <ClipboardCheck className="w-4 h-4 text-amber-500 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{s.name}</p>
                      {s.interpretation && <p className="text-xs text-slate-500 truncate">{s.interpretation}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1 border-green-300 text-green-700 hover:bg-green-50" onClick={() => setEditItem(s)}>
                      <CheckCircle2 className="w-3 h-3" /> Document
                    </Button>
                    <button onClick={() => { if (confirm("Remove this pending screening?")) deleteMut.mutate(s.id); }} className="text-slate-400 hover:text-red-500 p-1">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Completed Screenings */}
      <Card>
        <CardHeader className="pb-2 flex flex-row items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-green-600" />
            Completed Screenings
          </CardTitle>
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add Screening</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Add Screening</DialogTitle></DialogHeader>
              {scrForm((d) => addMut.mutate(d))}
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent>
          {completed.length === 0 ? (
            <p className="text-sm text-slate-400">No completed screenings recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-500 border-b">
                    <th className="pb-2 font-medium">Screening</th>
                    <th className="pb-2 font-medium">Date</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Score</th>
                    <th className="pb-2 font-medium">Interpretation</th>
                    <th className="pb-2 font-medium w-20"></th>
                  </tr>
                </thead>
                <tbody>
                  {completed.map(s => (
                    <tr key={s.id} className="border-b border-slate-50">
                      <td className="py-2 font-medium">{s.name}</td>
                      <td className="py-2 text-slate-500">{s.date || "—"}</td>
                      <td className="py-2">{statusBadge(s.status)}</td>
                      <td className="py-2 text-slate-500">{s.score || "—"}</td>
                      <td className="py-2 text-slate-500 max-w-40 truncate">{s.interpretation || "—"}</td>
                      <td className="py-2 flex gap-1">
                        <button onClick={() => setEditItem(s)} className="text-blue-500 hover:text-blue-700" aria-label="Edit screening">
                          <Edit className="w-3 h-3" />
                        </button>
                        <button onClick={() => { if (confirm("Delete this screening?")) deleteMut.mutate(s.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete screening">
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {editItem && (
        <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Document Screening: {editItem.name}</DialogTitle>
            </DialogHeader>
            {scrForm((d) => editMut.mutate(d), editItem)}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
