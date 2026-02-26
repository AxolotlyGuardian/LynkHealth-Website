import { useState } from "react";
import { useRoute, Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { queryClient } from "@/lib/queryClient";
import { adminFetch } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Heart, Pill, AlertTriangle, Activity, Shield, ClipboardList, Clock, FileText, Plus, Trash2, Edit, Home, Truck, Zap, ShieldAlert, Apple, CheckCircle2, XCircle, HelpCircle, MinusCircle, Save, RefreshCw, ClipboardCheck, ScrollText, UserCheck, MessageSquare, Pin, Send, X, Syringe, FlaskConical, Stethoscope, Scissors, Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import type { Patient, PatientCondition, PatientMedication, PatientAllergy, PatientVital, PatientInsurance, ProgramEnrollment, CarePlan, TimeLog, SdohAssessment, AcpRecord } from "@shared/schema";
import { insertPatientConditionSchema, insertPatientMedicationSchema, insertPatientAllergySchema, insertPatientVitalSchema, insertPatientInsuranceSchema, insertProgramEnrollmentSchema, insertTimeLogSchema } from "@shared/schema";

function getRiskBadge(level: string | null) {
  if (level === "high") return <Badge variant="destructive">High</Badge>;
  if (level === "medium") return <Badge className="bg-yellow-500 text-white">Medium</Badge>;
  if (level === "low") return <Badge className="bg-green-500 text-white">Low</Badge>;
  return <Badge variant="secondary">{level || "N/A"}</Badge>;
}

function InfoRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-sm font-medium text-slate-900">{value || "—"}</p>
    </div>
  );
}

function OverviewTab({ patient, id }: { patient: Patient; id: string }) {
  const { data: conditions } = useQuery<PatientCondition[]>({
    queryKey: ['/api/clinical/patients', id, 'conditions'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`); return res.json(); },
  });
  const { data: medications } = useQuery<PatientMedication[]>({
    queryKey: ['/api/clinical/patients', id, 'medications'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`); return res.json(); },
  });
  const { data: enrollments } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-base">Demographics</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <InfoRow label="First Name" value={patient.firstName} />
            <InfoRow label="Last Name" value={patient.lastName} />
            <InfoRow label="Date of Birth" value={patient.dateOfBirth} />
            <InfoRow label="Gender" value={patient.gender} />
            <InfoRow label="Phone" value={patient.phone} />
            <InfoRow label="Email" value={patient.email} />
            <InfoRow label="Address" value={patient.address} />
            <InfoRow label="City" value={patient.city} />
            <InfoRow label="State" value={patient.state} />
            <InfoRow label="Zip Code" value={patient.zipCode} />
            <InfoRow label="Emergency Contact" value={patient.emergencyContactName} />
            <InfoRow label="Emergency Phone" value={patient.emergencyContactPhone} />
            <InfoRow label="Consent Status" value={patient.consentStatus} />
            <InfoRow label="Risk Level" value={patient.riskLevel} />
          </div>
          {patient.notes && (
            <div className="mt-4">
              <p className="text-xs text-slate-500">Notes</p>
              <p className="text-sm text-slate-700 mt-1">{patient.notes}</p>
            </div>
          )}
        </CardContent>
      </Card>
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6 text-center">
            <Heart className="w-8 h-8 mx-auto text-red-500 mb-2" />
            <p className="text-2xl font-bold">{conditions?.length ?? 0}</p>
            <p className="text-xs text-slate-500">Conditions</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center">
            <Pill className="w-8 h-8 mx-auto text-blue-500 mb-2" />
            <p className="text-2xl font-bold">{medications?.filter(m => m.status === 'active').length ?? 0}</p>
            <p className="text-xs text-slate-500">Active Medications</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center">
            <ClipboardList className="w-8 h-8 mx-auto text-green-500 mb-2" />
            <p className="text-2xl font-bold">{enrollments?.length ?? 0}</p>
            <p className="text-xs text-slate-500">Enrollments</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ConditionsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientCondition | null>(null);
  const { data: conditions, isLoading } = useQuery<PatientCondition[]>({
    queryKey: ['/api/clinical/patients', id, 'conditions'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`); return res.json(); },
  });
  const form = useForm({ resolver: zodResolver(insertPatientConditionSchema.omit({ patientId: true })), defaultValues: { icdCode: "", description: "", status: "active", onsetDate: "", isPrimary: 0 } });
  const addMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/patients/${id}/conditions`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] }); toast({ title: "Condition added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/conditions/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] }); toast({ title: "Condition updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (cid: number) => { const res = await adminFetch(`/api/clinical/conditions/${cid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'conditions'] }); toast({ title: "Condition removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(c: PatientCondition) {
    setEditItem(c);
    form.reset({ icdCode: c.icdCode, description: c.description, status: c.status, onsetDate: c.onsetDate || "", isPrimary: c.isPrimary ?? 0 });
  }

  if (isLoading) return <p>Loading...</p>;

  const conditionForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="icdCode" render={({ field }) => (<FormItem><FormLabel>ICD Code</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Description</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="resolved">Resolved</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="onsetDate" render={({ field }) => (<FormItem><FormLabel>Onset Date</FormLabel><FormControl><Input type="date" {...field} value={field.value || ""} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="isPrimary" render={({ field }) => (<FormItem><FormLabel>Primary Condition</FormLabel><Select onValueChange={(v) => field.onChange(parseInt(v))} value={String(field.value)}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="1">Yes</SelectItem><SelectItem value="0">No</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Condition")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Conditions</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Condition</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Condition</DialogTitle></DialogHeader>{conditionForm}</DialogContent>
        </Dialog>
      </div>
      {!conditions?.length ? <p className="text-slate-500 text-sm py-8 text-center">No conditions recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>ICD Code</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead><TableHead>Onset</TableHead><TableHead>Primary</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {conditions.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-mono">{c.icdCode}</TableCell>
                <TableCell>{c.description}</TableCell>
                <TableCell><Badge variant={c.status === 'active' ? 'default' : 'secondary'}>{c.status}</Badge></TableCell>
                <TableCell>{c.onsetDate || "—"}</TableCell>
                <TableCell>{c.isPrimary ? "Yes" : "No"}</TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(c)} aria-label="Edit"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this item?")) delMut.mutate(c.id); }} aria-label="Delete"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Condition</DialogTitle></DialogHeader>{conditionForm}</DialogContent>
      </Dialog>
    </div>
  );
}

function MedicationsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientMedication | null>(null);
  const { data: meds, isLoading } = useQuery<PatientMedication[]>({
    queryKey: ['/api/clinical/patients', id, 'medications'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`); return res.json(); },
  });
  const form = useForm({ defaultValues: { name: "", dosage: "", frequency: "", prescribedBy: "", status: "active" } });
  const addMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/patients/${id}/medications`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] }); toast({ title: "Medication added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/medications/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] }); toast({ title: "Medication updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (mid: number) => { const res = await adminFetch(`/api/clinical/medications/${mid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'medications'] }); toast({ title: "Medication removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(m: PatientMedication) {
    setEditItem(m);
    form.reset({ name: m.name, dosage: m.dosage || "", frequency: m.frequency || "", prescribedBy: m.prescribedBy || "", status: m.status || "active" });
  }

  if (isLoading) return <p>Loading...</p>;

  // Medication interaction checking - common known pairs
  const INTERACTIONS: [string, string, string][] = [
    ["warfarin", "aspirin", "Increased bleeding risk"],
    ["warfarin", "ibuprofen", "Increased bleeding risk"],
    ["warfarin", "nsaid", "Increased bleeding risk"],
    ["metformin", "contrast", "Risk of lactic acidosis"],
    ["lisinopril", "potassium", "Hyperkalemia risk"],
    ["lisinopril", "spironolactone", "Hyperkalemia risk"],
    ["simvastatin", "amiodarone", "Increased myopathy risk"],
    ["simvastatin", "amlodipine", "Increased myopathy risk"],
    ["methotrexate", "nsaid", "Methotrexate toxicity risk"],
    ["methotrexate", "ibuprofen", "Methotrexate toxicity risk"],
    ["digoxin", "amiodarone", "Digoxin toxicity risk"],
    ["clopidogrel", "omeprazole", "Reduced clopidogrel efficacy"],
    ["ssri", "tramadol", "Serotonin syndrome risk"],
    ["fluoxetine", "tramadol", "Serotonin syndrome risk"],
    ["sertraline", "tramadol", "Serotonin syndrome risk"],
    ["lithium", "lisinopril", "Lithium toxicity risk"],
    ["lithium", "ibuprofen", "Lithium toxicity risk"],
  ];

  const activeMeds = (meds || []).filter(m => m.status === "active").map(m => m.name.toLowerCase());
  const interactions: string[] = [];
  for (const [drug1, drug2, warning] of INTERACTIONS) {
    const has1 = activeMeds.some(n => n.includes(drug1));
    const has2 = activeMeds.some(n => n.includes(drug2));
    if (has1 && has2) interactions.push(`${drug1} + ${drug2}: ${warning}`);
  }

  const medForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="dosage" render={({ field }) => (<FormItem><FormLabel>Dosage</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="frequency" render={({ field }) => (<FormItem><FormLabel>Frequency</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="prescribedBy" render={({ field }) => (<FormItem><FormLabel>Prescribed By</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="discontinued">Discontinued</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Medication")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      {interactions.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3" role="alert">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            <span className="font-semibold text-sm text-red-700">Drug Interaction Warning</span>
          </div>
          <ul className="text-xs text-red-600 space-y-1 ml-6 list-disc">
            {interactions.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
          <p className="text-[10px] text-red-400 mt-2">Based on common known interactions. Always verify with clinical pharmacist.</p>
        </div>
      )}
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Medications</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Medication</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Medication</DialogTitle></DialogHeader>{medForm}</DialogContent>
        </Dialog>
      </div>
      {!meds?.length ? <p className="text-slate-500 text-sm py-8 text-center">No medications recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Dosage</TableHead><TableHead>Frequency</TableHead><TableHead>Prescribed By</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {meds.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">{m.name}</TableCell>
                <TableCell>{m.dosage || "—"}</TableCell>
                <TableCell>{m.frequency || "—"}</TableCell>
                <TableCell>{m.prescribedBy || "—"}</TableCell>
                <TableCell><Badge variant={m.status === 'active' ? 'default' : 'secondary'}>{m.status}</Badge></TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(m)} aria-label="Edit medication"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this medication?")) delMut.mutate(m.id); }} aria-label="Delete medication"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Medication</DialogTitle></DialogHeader>{medForm}</DialogContent>
      </Dialog>
    </div>
  );
}

function AllergiesTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientAllergy | null>(null);
  const { data: allergies, isLoading } = useQuery<PatientAllergy[]>({
    queryKey: ['/api/clinical/patients', id, 'allergies'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/allergies`); return res.json(); },
  });
  const form = useForm({ defaultValues: { allergen: "", reaction: "", severity: "moderate", status: "active" } });
  const addMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/patients/${id}/allergies`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'allergies'] }); toast({ title: "Allergy added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/allergies/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'allergies'] }); toast({ title: "Allergy updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (aid: number) => { const res = await adminFetch(`/api/clinical/allergies/${aid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'allergies'] }); toast({ title: "Allergy removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(a: PatientAllergy) {
    setEditItem(a);
    form.reset({ allergen: a.allergen, reaction: a.reaction || "", severity: a.severity || "moderate", status: a.status || "active" });
  }

  if (isLoading) return <p>Loading...</p>;

  const allergyForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="allergen" render={({ field }) => (<FormItem><FormLabel>Allergen</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="reaction" render={({ field }) => (<FormItem><FormLabel>Reaction</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="severity" render={({ field }) => (<FormItem><FormLabel>Severity</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="mild">Mild</SelectItem><SelectItem value="moderate">Moderate</SelectItem><SelectItem value="severe">Severe</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="status" render={({ field }) => (<FormItem><FormLabel>Status</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="inactive">Inactive</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Allergy")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Allergies</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Allergy</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Allergy</DialogTitle></DialogHeader>{allergyForm}</DialogContent>
        </Dialog>
      </div>
      {!allergies?.length ? <p className="text-slate-500 text-sm py-8 text-center">No allergies recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Allergen</TableHead><TableHead>Reaction</TableHead><TableHead>Severity</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {allergies.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{a.allergen}</TableCell>
                <TableCell>{a.reaction || "—"}</TableCell>
                <TableCell><Badge variant={a.severity === 'severe' ? 'destructive' : 'secondary'}>{a.severity}</Badge></TableCell>
                <TableCell><Badge variant={a.status === 'active' ? 'default' : 'secondary'}>{a.status}</Badge></TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(a)} aria-label="Edit allergy"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this allergy?")) delMut.mutate(a.id); }} aria-label="Delete allergy"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Allergy</DialogTitle></DialogHeader>{allergyForm}</DialogContent>
      </Dialog>
    </div>
  );
}

const VITAL_RANGES: Record<string, { normal: string; warn: (v: string) => boolean }> = {
  blood_pressure: { normal: "< 120/80 mmHg", warn: (v) => { const m = v.match(/(\d+)\s*\/\s*(\d+)/); return m ? (parseInt(m[1]) >= 140 || parseInt(m[2]) >= 90) : false; } },
  "Blood Pressure": { normal: "< 120/80 mmHg", warn: (v) => { const m = v.match(/(\d+)\s*\/?\s*(\d*)/); return m ? (parseInt(m[1]) >= 140 || (m[2] ? parseInt(m[2]) >= 90 : false)) : false; } },
  heart_rate: { normal: "60-100 bpm", warn: (v) => { const n = parseFloat(v); return n < 50 || n > 110; } },
  "Heart Rate": { normal: "60-100 bpm", warn: (v) => { const n = parseFloat(v); return n < 50 || n > 110; } },
  temperature: { normal: "97.8-99.1 °F", warn: (v) => { const n = parseFloat(v); return n > 100.4 || n < 96; } },
  weight: { normal: "—", warn: () => false },
  "Weight": { normal: "—", warn: () => false },
  blood_glucose: { normal: "70-140 mg/dL", warn: (v) => { const n = parseFloat(v); return n < 60 || n > 180; } },
  "Blood Glucose": { normal: "70-140 mg/dL", warn: (v) => { const n = parseFloat(v); return n < 60 || n > 180; } },
  oxygen_saturation: { normal: ">= 95%", warn: (v) => { const n = parseFloat(v); return n < 92; } },
  "Oxygen Saturation": { normal: ">= 95%", warn: (v) => { const n = parseFloat(v); return n < 92; } },
  respiratory_rate: { normal: "12-20 breaths/min", warn: (v) => { const n = parseFloat(v); return n < 10 || n > 24; } },
  "Respiratory Rate": { normal: "12-20 breaths/min", warn: (v) => { const n = parseFloat(v); return n < 10 || n > 24; } },
};

function VitalsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data: vitals, isLoading } = useQuery<PatientVital[]>({
    queryKey: ['/api/clinical/patients', id, 'vitals'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/vitals?limit=50`); return res.json(); },
  });
  const form = useForm({ defaultValues: { vitalType: "blood_pressure", value: "", unit: "" } });
  const addMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/patients/${id}/vitals`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'vitals'] }); toast({ title: "Vital recorded" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Vitals</h3>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Vital</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Record Vital</DialogTitle></DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => addMut.mutate(v))} className="space-y-3">
                <FormField control={form.control} name="vitalType" render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="blood_pressure">Blood Pressure</SelectItem><SelectItem value="heart_rate">Heart Rate</SelectItem><SelectItem value="temperature">Temperature</SelectItem><SelectItem value="weight">Weight</SelectItem><SelectItem value="blood_glucose">Blood Glucose</SelectItem><SelectItem value="oxygen_saturation">Oxygen Saturation</SelectItem><SelectItem value="respiratory_rate">Respiratory Rate</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="value" render={({ field }) => (<FormItem><FormLabel>Value</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="unit" render={({ field }) => (<FormItem><FormLabel>Unit</FormLabel><FormControl><Input {...field} placeholder="e.g. mmHg, bpm, °F" /></FormControl><FormMessage /></FormItem>)} />
                <Button type="submit" disabled={addMut.isPending} className="w-full">{addMut.isPending ? "Recording..." : "Record Vital"}</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
      {!vitals?.length ? <p className="text-slate-500 text-sm py-8 text-center">No vitals recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Value</TableHead><TableHead>Normal Range</TableHead><TableHead>Unit</TableHead><TableHead>Recorded At</TableHead></TableRow></TableHeader>
          <TableBody>
            {vitals.map((v) => {
              const range = VITAL_RANGES[v.vitalType];
              const isAbnormal = range?.warn(v.value);
              return (
                <TableRow key={v.id} className={isAbnormal ? "bg-red-50" : ""}>
                  <TableCell className="capitalize">{v.vitalType.replace(/_/g, ' ')}</TableCell>
                  <TableCell className={`font-medium ${isAbnormal ? "text-red-700 font-bold" : ""}`}>
                    {v.value}
                    {isAbnormal && <AlertTriangle className="w-3.5 h-3.5 inline ml-1 text-red-500" />}
                  </TableCell>
                  <TableCell className="text-xs text-slate-500">{range?.normal || "—"}</TableCell>
                  <TableCell>{v.unit || "—"}</TableCell>
                  <TableCell>{v.recordedAt ? new Date(v.recordedAt).toLocaleString() : "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function InsuranceTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<PatientInsurance | null>(null);
  const { data: insurance, isLoading } = useQuery<PatientInsurance[]>({
    queryKey: ['/api/clinical/patients', id, 'insurance'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/insurance`); return res.json(); },
  });
  const form = useForm({ defaultValues: { payerName: "", memberId: "", groupNumber: "", planName: "", insuranceType: "primary", status: "active" } });
  const addMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/patients/${id}/insurance`, { method: 'POST', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'insurance'] }); toast({ title: "Insurance added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const editMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/insurance/${editItem!.id}`, { method: 'PUT', body: JSON.stringify(vals) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'insurance'] }); toast({ title: "Insurance updated" }); setEditItem(null); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });
  const delMut = useMutation({
    mutationFn: async (iid: number) => { const res = await adminFetch(`/api/clinical/insurance/${iid}`, { method: 'DELETE' }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'insurance'] }); toast({ title: "Insurance removed" }); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  function openEdit(i: PatientInsurance) {
    setEditItem(i);
    form.reset({ payerName: i.payerName || "", memberId: i.memberId || "", groupNumber: i.groupNumber || "", planName: i.planName || "", insuranceType: i.insuranceType || "primary", status: i.status || "active" });
  }

  if (isLoading) return <p>Loading...</p>;

  const insForm = (
    <Form {...form}>
      <form onSubmit={form.handleSubmit((v) => editItem ? editMut.mutate(v) : addMut.mutate(v))} className="space-y-3">
        <FormField control={form.control} name="payerName" render={({ field }) => (<FormItem><FormLabel>Payer Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="memberId" render={({ field }) => (<FormItem><FormLabel>Member ID</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="groupNumber" render={({ field }) => (<FormItem><FormLabel>Group Number</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="planName" render={({ field }) => (<FormItem><FormLabel>Plan Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
        <FormField control={form.control} name="insuranceType" render={({ field }) => (<FormItem><FormLabel>Type</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="primary">Primary</SelectItem><SelectItem value="secondary">Secondary</SelectItem><SelectItem value="tertiary">Tertiary</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
        <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="w-full">{editItem ? (editMut.isPending ? "Saving..." : "Save Changes") : (addMut.isPending ? "Adding..." : "Add Insurance")}</Button>
      </form>
    </Form>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Insurance</h3>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) form.reset(); }}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Insurance</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Insurance</DialogTitle></DialogHeader>{insForm}</DialogContent>
        </Dialog>
      </div>
      {!insurance?.length ? <p className="text-slate-500 text-sm py-8 text-center">No insurance records yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Payer</TableHead><TableHead>Member ID</TableHead><TableHead>Group #</TableHead><TableHead>Plan</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {insurance.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="font-medium">{i.payerName}</TableCell>
                <TableCell>{i.memberId || "—"}</TableCell>
                <TableCell>{i.groupNumber || "—"}</TableCell>
                <TableCell>{i.planName || "—"}</TableCell>
                <TableCell className="capitalize">{i.insuranceType}</TableCell>
                <TableCell><Badge variant={i.status === 'active' ? 'default' : 'secondary'}>{i.status}</Badge></TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(i)} aria-label="Edit insurance"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { if (confirm("Delete this insurance record?")) delMut.mutate(i.id); }} aria-label="Delete insurance"><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editItem} onOpenChange={(o) => { if (!o) { setEditItem(null); form.reset(); } }}>
        <DialogContent><DialogHeader><DialogTitle>Edit Insurance</DialogTitle></DialogHeader>{insForm}</DialogContent>
      </Dialog>
    </div>
  );
}

function ConsentBadge({ obtained, date }: { obtained: number | null; date: string | null }) {
  if (obtained) {
    return (
      <Badge className="bg-green-100 text-green-800 border-green-200 gap-1 text-[11px]">
        <ClipboardCheck className="w-3 h-3" /> Obtained{date ? ` · ${new Date(date).toLocaleDateString()}` : ""}
      </Badge>
    );
  }
  return <Badge variant="outline" className="text-amber-700 border-amber-300 text-[11px]">Pending</Badge>;
}

// ============================================================
// Procedures Tab
// ============================================================
function ProceduresTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const { data: procedures = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/clinical/patients/${id}/procedures`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/procedures`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/patients/${id}/procedures`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/procedures`] }); setAddOpen(false); toast({ title: "Procedure added" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/procedures/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/procedures`] }); setEditItem(null); toast({ title: "Procedure updated" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (procId: number) => adminFetch(`/api/clinical/procedures/${procId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/procedures`] }); toast({ title: "Procedure deleted" }); } });

  const procForm = (onSubmit: (d: any) => void, defaults?: any) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd)); }} className="grid grid-cols-2 gap-3">
      <Input name="description" placeholder="Description *" required defaultValue={defaults?.description} className="col-span-2" />
      <Input name="procedureCode" placeholder="Procedure code" defaultValue={defaults?.procedureCode} />
      <Input name="codeSystem" placeholder="Code system (CPT, HCPCS)" defaultValue={defaults?.codeSystem} />
      <select name="status" defaultValue={defaults?.status || "completed"} className="border rounded px-3 py-2 text-sm"><option value="completed">Completed</option><option value="in-progress">In Progress</option><option value="preparation">Preparation</option></select>
      <Input name="performedDate" type="date" placeholder="Date performed" defaultValue={defaults?.performedDate} />
      <Input name="performer" placeholder="Performer" defaultValue={defaults?.performer} />
      <Input name="category" placeholder="Category" defaultValue={defaults?.category} />
      <Textarea name="notes" placeholder="Notes" defaultValue={defaults?.notes} className="col-span-2" />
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
            <tbody>{procedures.map((p: any) => (<tr key={p.id} className="border-b border-slate-50"><td className="py-2">{p.description}</td><td className="py-2 text-slate-500">{p.procedureCode || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{p.status}</Badge></td><td className="py-2 text-slate-500">{p.performedDate || "—"}</td><td className="py-2 text-slate-500">{p.performer || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(p)} className="text-blue-500 hover:text-blue-700"><Edit className="w-3 h-3" /></button><button onClick={() => deleteMut.mutate(p.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Procedure</DialogTitle></DialogHeader>{procForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}

// ============================================================
// Immunizations Tab
// ============================================================
function ImmunizationsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const { data: immunizations = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/clinical/patients/${id}/immunizations`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/immunizations`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/patients/${id}/immunizations`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/immunizations`] }); setAddOpen(false); toast({ title: "Immunization added" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/immunizations/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/immunizations`] }); setEditItem(null); toast({ title: "Immunization updated" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (immId: number) => adminFetch(`/api/clinical/immunizations/${immId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/immunizations`] }); toast({ title: "Immunization deleted" }); } });

  const immForm = (onSubmit: (d: any) => void, defaults?: any) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd)); }} className="grid grid-cols-2 gap-3">
      <Input name="name" placeholder="Vaccine name *" required defaultValue={defaults?.name} className="col-span-2" />
      <Input name="date" type="date" placeholder="Date administered" defaultValue={defaults?.date} />
      <select name="status" defaultValue={defaults?.status || "completed"} className="border rounded px-3 py-2 text-sm"><option value="completed">Completed</option><option value="not-done">Not Done</option><option value="entered-in-error">Entered in Error</option></select>
      <Input name="site" placeholder="Site (e.g., Left arm)" defaultValue={defaults?.site} />
      <Input name="route" placeholder="Route (e.g., IM)" defaultValue={defaults?.route} />
      <Input name="doseQuantity" placeholder="Dose quantity" defaultValue={defaults?.doseQuantity} />
      <Input name="performer" placeholder="Performer" defaultValue={defaults?.performer} />
      <Input name="lotNumber" placeholder="Lot number" defaultValue={defaults?.lotNumber} />
      <Input name="expirationDate" type="date" placeholder="Expiration date" defaultValue={defaults?.expirationDate} />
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
            <tbody>{immunizations.map((im: any) => (<tr key={im.id} className="border-b border-slate-50"><td className="py-2">{im.name}</td><td className="py-2 text-slate-500">{im.date || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{im.status}</Badge></td><td className="py-2 text-slate-500">{[im.site, im.route].filter(Boolean).join(" / ") || "—"}</td><td className="py-2 text-slate-500">{im.lotNumber || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(im)} className="text-blue-500 hover:text-blue-700"><Edit className="w-3 h-3" /></button><button onClick={() => deleteMut.mutate(im.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Immunization</DialogTitle></DialogHeader>{immForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}

// ============================================================
// Lab Results Tab
// ============================================================
function LabResultsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const { data: labs = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/clinical/patients/${id}/lab-results`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/lab-results`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/patients/${id}/lab-results`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/lab-results`] }); setAddOpen(false); toast({ title: "Lab result added" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/lab-results/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/lab-results`] }); setEditItem(null); toast({ title: "Lab result updated" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (labId: number) => adminFetch(`/api/clinical/lab-results/${labId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/lab-results`] }); toast({ title: "Lab result deleted" }); } });

  const labForm = (onSubmit: (d: any) => void, defaults?: any) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd)); }} className="grid grid-cols-2 gap-3">
      <Input name="name" placeholder="Test name *" required defaultValue={defaults?.name} className="col-span-2" />
      <Input name="code" placeholder="LOINC/lab code" defaultValue={defaults?.code} />
      <select name="status" defaultValue={defaults?.status || "final"} className="border rounded px-3 py-2 text-sm"><option value="final">Final</option><option value="preliminary">Preliminary</option><option value="cancelled">Cancelled</option><option value="entered-in-error">Entered in Error</option></select>
      <Input name="date" type="date" placeholder="Result date" defaultValue={defaults?.date} />
      <Input name="category" placeholder="Category (e.g., Chemistry)" defaultValue={defaults?.category} />
      <Input name="performer" placeholder="Performing lab" defaultValue={defaults?.performer} />
      <Textarea name="conclusion" placeholder="Conclusion / interpretation" defaultValue={defaults?.conclusion} className="col-span-2" />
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
            <tbody>{labs.map((l: any) => (<tr key={l.id} className="border-b border-slate-50"><td className="py-2">{l.name}</td><td className="py-2 text-slate-500">{l.code || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{l.status}</Badge></td><td className="py-2 text-slate-500">{l.date || "—"}</td><td className="py-2 text-slate-500 max-w-40 truncate">{l.conclusion || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(l)} className="text-blue-500 hover:text-blue-700"><Edit className="w-3 h-3" /></button><button onClick={() => deleteMut.mutate(l.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Lab Result</DialogTitle></DialogHeader>{labForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}

// ============================================================
// Screenings Tab
// ============================================================
function ScreeningsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const { data: screenings = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/clinical/patients/${id}/screenings`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/screenings`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/patients/${id}/screenings`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/screenings`] }); setAddOpen(false); toast({ title: "Screening added" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/screenings/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/screenings`] }); setEditItem(null); toast({ title: "Screening updated" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (scrId: number) => adminFetch(`/api/clinical/screenings/${scrId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/screenings`] }); toast({ title: "Screening deleted" }); } });

  const scrForm = (onSubmit: (d: any) => void, defaults?: any) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd)); }} className="grid grid-cols-2 gap-3">
      <Input name="name" placeholder="Screening name *" required defaultValue={defaults?.name} className="col-span-2" />
      <Input name="date" type="date" placeholder="Date" defaultValue={defaults?.date} />
      <select name="status" defaultValue={defaults?.status || "completed"} className="border rounded px-3 py-2 text-sm"><option value="completed">Completed</option><option value="amended">Amended</option><option value="entered-in-error">Entered in Error</option></select>
      <Input name="score" placeholder="Score" defaultValue={defaults?.score} />
      <Input name="performer" placeholder="Performer" defaultValue={defaults?.performer} />
      <Textarea name="interpretation" placeholder="Interpretation" defaultValue={defaults?.interpretation} className="col-span-2" />
      <Button type="submit" disabled={addMut.isPending || editMut.isPending} className="col-span-2">{(addMut.isPending || editMut.isPending) ? "Saving..." : "Save"}</Button>
    </form>
  );

  if (isLoading) return <p className="text-sm text-slate-400 py-4">Loading...</p>;
  return (
    <Card>
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <CardTitle className="text-sm">Screenings</CardTitle>
        <Dialog open={addOpen} onOpenChange={setAddOpen}><DialogTrigger asChild><Button size="sm" variant="outline"><Plus className="w-3 h-3 mr-1" />Add</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>Add Screening</DialogTitle></DialogHeader>{scrForm((d) => addMut.mutate(d))}</DialogContent></Dialog>
      </CardHeader>
      <CardContent>
        {screenings.length === 0 ? <p className="text-sm text-slate-400">No screenings recorded.</p> : (
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-slate-500 border-b"><th className="pb-2 font-medium">Screening</th><th className="pb-2 font-medium">Date</th><th className="pb-2 font-medium">Status</th><th className="pb-2 font-medium">Score</th><th className="pb-2 font-medium">Interpretation</th><th className="pb-2 font-medium w-20"></th></tr></thead>
            <tbody>{screenings.map((s: any) => (<tr key={s.id} className="border-b border-slate-50"><td className="py-2">{s.name}</td><td className="py-2 text-slate-500">{s.date || "—"}</td><td className="py-2"><Badge variant="outline" className="text-xs">{s.status}</Badge></td><td className="py-2 text-slate-500">{s.score || "—"}</td><td className="py-2 text-slate-500 max-w-40 truncate">{s.interpretation || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(s)} className="text-blue-500 hover:text-blue-700"><Edit className="w-3 h-3" /></button><button onClick={() => deleteMut.mutate(s.id)} className="text-red-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Screening</DialogTitle></DialogHeader>{scrForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}

// ============================================================
// Referrals Tab
// ============================================================
function ReferralsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const { data: referrals = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/clinical/patients/${id}/referrals`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/referrals`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/patients/${id}/referrals`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/referrals`] }); setAddOpen(false); toast({ title: "Referral created" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/referrals/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/referrals`] }); setEditItem(null); toast({ title: "Referral updated" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (refId: number) => adminFetch(`/api/clinical/referrals/${refId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/referrals`] }); toast({ title: "Referral deleted" }); } });

  const refForm = (onSubmit: (d: any) => void, defaults?: any) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); onSubmit(Object.fromEntries(fd)); }} className="grid grid-cols-2 gap-3">
      <select name="referralType" defaultValue={defaults?.referralType || "specialist"} className="border rounded px-3 py-2 text-sm" aria-label="Referral type"><option value="specialist">Specialist</option><option value="imaging">Imaging</option><option value="lab">Lab</option><option value="therapy">Therapy</option><option value="other">Other</option></select>
      <select name="urgency" defaultValue={defaults?.urgency || "routine"} className="border rounded px-3 py-2 text-sm" aria-label="Urgency"><option value="routine">Routine</option><option value="urgent">Urgent</option><option value="stat">STAT</option></select>
      <Input name="referredTo" placeholder="Referred to (provider/facility) *" required defaultValue={defaults?.referredTo} className="col-span-2" />
      <Input name="referredBy" placeholder="Referred by" defaultValue={defaults?.referredBy} />
      <select name="status" defaultValue={defaults?.status || "pending"} className="border rounded px-3 py-2 text-sm" aria-label="Status"><option value="pending">Pending</option><option value="sent">Sent</option><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
      <Textarea name="reason" placeholder="Reason for referral *" required defaultValue={defaults?.reason} className="col-span-2" />
      <Input name="scheduledDate" type="date" placeholder="Scheduled date" defaultValue={defaults?.scheduledDate} />
      <Input name="completedDate" type="date" placeholder="Completed date" defaultValue={defaults?.completedDate} />
      <Textarea name="notes" placeholder="Notes" defaultValue={defaults?.notes} className="col-span-2" />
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
            <tbody>{referrals.map((r: any) => (<tr key={r.id} className="border-b border-slate-50"><td className="py-2 capitalize">{r.referralType}</td><td className="py-2">{r.referredTo}</td><td className="py-2"><Badge className={`text-xs ${urgencyColor(r.urgency)}`}>{r.urgency}</Badge></td><td className="py-2"><Badge className={`text-xs ${statusColor(r.status)}`}>{r.status}</Badge></td><td className="py-2 text-slate-500">{r.scheduledDate || r.completedDate || "—"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(r)} className="text-blue-500 hover:text-blue-700" aria-label="Edit referral"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this referral?")) deleteMut.mutate(r.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete referral"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit Referral</DialogTitle></DialogHeader>{refForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}

// ============================================================
// RPM Thresholds Tab
// ============================================================
function RpmTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const { data: configs = [], isLoading } = useQuery<any[]>({
    queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/rpm-thresholds`).then(r => r.json()),
  });
  const addMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/patients/${id}/rpm-thresholds`, { method: 'POST', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`] }); setAddOpen(false); toast({ title: "Threshold added" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const editMut = useMutation({ mutationFn: (data: any) => adminFetch(`/api/clinical/rpm-thresholds/${editItem?.id}`, { method: 'PUT', body: JSON.stringify(data) }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`] }); setEditItem(null); toast({ title: "Threshold updated" }); }, onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }) });
  const deleteMut = useMutation({ mutationFn: (cfgId: number) => adminFetch(`/api/clinical/rpm-thresholds/${cfgId}`, { method: 'DELETE' }), onSuccess: () => { queryClient.invalidateQueries({ queryKey: [`/api/clinical/patients/${id}/rpm-thresholds`] }); toast({ title: "Threshold deleted" }); } });

  const rpmForm = (onSubmit: (d: any) => void, defaults?: any) => (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); const data: any = Object.fromEntries(fd); ['highValue1','lowValue1','highValue2','lowValue2'].forEach(k => { if (data[k]) data[k] = parseFloat(data[k]); else delete data[k]; }); data.isActive = data.isActive === "true"; data.notifyCareManager = data.notifyCareManager === "true"; onSubmit(data); }} className="grid grid-cols-2 gap-3">
      <select name="metric" defaultValue={defaults?.metric || "blood_pressure"} className="border rounded px-3 py-2 text-sm col-span-2" aria-label="Metric">
        <option value="blood_pressure">Blood Pressure</option><option value="heart_rate">Heart Rate</option><option value="blood_glucose">Blood Glucose</option><option value="oxygen_saturation">SpO2</option><option value="weight">Weight</option><option value="respiratory_rate">Respiratory Rate</option><option value="temperature">Temperature</option>
      </select>
      <Input name="highValue1" type="number" step="0.1" placeholder="High threshold (systolic)" defaultValue={defaults?.highValue1} />
      <Input name="lowValue1" type="number" step="0.1" placeholder="Low threshold (systolic)" defaultValue={defaults?.lowValue1} />
      <Input name="highValue2" type="number" step="0.1" placeholder="High threshold 2 (diastolic)" defaultValue={defaults?.highValue2} />
      <Input name="lowValue2" type="number" step="0.1" placeholder="Low threshold 2 (diastolic)" defaultValue={defaults?.lowValue2} />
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
            <tbody>{configs.map((c: any) => (<tr key={c.id} className="border-b border-slate-50"><td className="py-2 capitalize">{c.metric.replace(/_/g, " ")}</td><td className="py-2 text-slate-600">{c.highValue1 != null ? `${c.highValue1}${c.highValue2 != null ? `/${c.highValue2}` : ""}` : "—"}</td><td className="py-2 text-slate-600">{c.lowValue1 != null ? `${c.lowValue1}${c.lowValue2 != null ? `/${c.lowValue2}` : ""}` : "—"}</td><td className="py-2">{c.isActive ? <Badge className="bg-green-100 text-green-700 text-xs">Active</Badge> : <Badge variant="outline" className="text-xs">Off</Badge>}</td><td className="py-2">{c.notifyCareManager ? "Yes" : "No"}</td><td className="py-2 flex gap-1"><button onClick={() => setEditItem(c)} className="text-blue-500 hover:text-blue-700" aria-label="Edit threshold"><Edit className="w-3 h-3" /></button><button onClick={() => { if (confirm("Delete this threshold?")) deleteMut.mutate(c.id); }} className="text-red-400 hover:text-red-600" aria-label="Delete threshold"><Trash2 className="w-3 h-3" /></button></td></tr>))}</tbody></table></div>
        )}
        {editItem && <Dialog open={!!editItem} onOpenChange={() => setEditItem(null)}><DialogContent><DialogHeader><DialogTitle>Edit RPM Threshold</DialogTitle></DialogHeader>{rpmForm((d) => editMut.mutate(d), editItem)}</DialogContent></Dialog>}
      </CardContent>
    </Card>
  );
}

function EnrollmentsTab({ id, patient }: { id: string; patient: Patient }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [consentEnrollment, setConsentEnrollment] = useState<ProgramEnrollment | null>(null);
  const [consentDate, setConsentDate] = useState("");
  const [consentObtained, setConsentObtained] = useState(false);

  const { data: enrollments, isLoading } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
  });

  const form = useForm({ defaultValues: { programType: "CCM" } });

  const addMut = useMutation({
    mutationFn: async (vals: any) => {
      const res = await adminFetch(`/api/clinical/enrollments`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), practiceId: patient.practiceId, programType: vals.programType }) });
      if (!res.ok) throw new Error(await res.text());
      const enrollment = await res.json();
      // Auto-create a care plan for the new enrollment
      try {
        await adminFetch(`/api/clinical/care-plans`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), enrollmentId: enrollment.id, title: `${vals.programType} Care Plan`, status: "active" }) });
      } catch { /* care plan creation is best-effort */ }
      return enrollment;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'enrollments'] }); queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] }); toast({ title: "Enrolled with care plan created" }); setAddOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  const consentMut = useMutation({
    mutationFn: async () => {
      if (!consentEnrollment) return;
      const res = await adminFetch(`/api/clinical/enrollments/${consentEnrollment.id}`, {
        method: 'PUT',
        body: JSON.stringify({ consentObtained: consentObtained ? 1 : 0, consentDate: consentDate || null }),
      });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'enrollments'] });
      toast({ title: "Consent recorded" });
      setConsentEnrollment(null);
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function openConsent(e: ProgramEnrollment) {
    setConsentEnrollment(e);
    setConsentObtained(!!e.consentObtained);
    setConsentDate(e.consentDate || "");
  }

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Program Enrollments</h3>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Enrollment</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Enroll in Program</DialogTitle></DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => addMut.mutate(v))} className="space-y-3">
                <FormField control={form.control} name="programType" render={({ field }) => (
                  <FormItem><FormLabel>Program</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>{["CCM","PCM","BHI","RPM","RTM","TCM","APCM","AWV"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                    </Select><FormMessage />
                  </FormItem>
                )} />
                <Button type="submit" disabled={addMut.isPending} className="w-full">{addMut.isPending ? "Enrolling..." : "Enroll"}</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {!enrollments?.length ? <p className="text-slate-500 text-sm py-8 text-center">No program enrollments yet.</p> : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Program</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Enrolled At</TableHead>
              <TableHead>Consent</TableHead>
              <TableHead>Care Manager</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {enrollments.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="font-medium">{e.programType}</TableCell>
                <TableCell><Badge variant={e.status === 'enrolled' ? 'default' : 'secondary'}>{e.status}</Badge></TableCell>
                <TableCell className="text-sm text-slate-500">{e.enrolledAt ? new Date(e.enrolledAt).toLocaleDateString() : "—"}</TableCell>
                <TableCell><ConsentBadge obtained={e.consentObtained} date={e.consentDate} /></TableCell>
                <TableCell className="text-sm text-slate-500">{e.assignedCareManagerId || "—"}</TableCell>
                <TableCell>
                  <Button size="sm" variant="outline" onClick={() => openConsent(e)} className="h-7 text-xs gap-1">
                    <ClipboardCheck className="w-3 h-3" /> Record Consent
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Consent Dialog */}
      <Dialog open={!!consentEnrollment} onOpenChange={(o) => { if (!o) setConsentEnrollment(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Consent — {consentEnrollment?.programType}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConsentObtained(!consentObtained)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${
                  consentObtained
                    ? "bg-green-50 border-green-400 text-green-800"
                    : "bg-slate-50 border-slate-200 text-slate-600"
                }`}
              >
                <ClipboardCheck className={`w-4 h-4 ${consentObtained ? "text-green-600" : "text-slate-400"}`} />
                {consentObtained ? "Consent Obtained" : "Consent Not Yet Obtained"}
              </button>
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Consent Date</label>
              <Input type="date" value={consentDate} onChange={e => setConsentDate(e.target.value)} />
            </div>
            <div className="flex gap-3 pt-1">
              <Button onClick={() => consentMut.mutate()} disabled={consentMut.isPending} className="gap-1">
                <Save className="w-4 h-4" />{consentMut.isPending ? "Saving..." : "Save"}
              </Button>
              <Button variant="outline" onClick={() => setConsentEnrollment(null)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CarePlansTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<CarePlan | null>(null);
  const { data: plans, isLoading } = useQuery<CarePlan[]>({
    queryKey: ['/api/clinical/patients', id, 'care-plans'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/care-plans`); return res.json(); },
  });
  const { data: enrollments } = useQuery<ProgramEnrollment[]>({
    queryKey: ['/api/clinical/patients', id, 'enrollments'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/enrollments`); return res.json(); },
  });

  const [cpTitle, setCpTitle] = useState("");
  const [cpEnrollmentId, setCpEnrollmentId] = useState("");
  const [cpStatus, setCpStatus] = useState("active");

  const addMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/care-plans`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), enrollmentId: parseInt(cpEnrollmentId), title: cpTitle, status: "active" }) });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] }); toast({ title: "Care plan created" }); setAddOpen(false); setCpTitle(""); setCpEnrollmentId(""); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  const editMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/care-plans/${editPlan!.id}`, { method: 'PUT', body: JSON.stringify({ title: cpTitle, status: cpStatus }) });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'care-plans'] }); toast({ title: "Care plan updated" }); setEditPlan(null); },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function openEditPlan(p: CarePlan) {
    setEditPlan(p);
    setCpTitle(p.title);
    setCpStatus(p.status);
  }

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Care Plans</h3>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Create Care Plan</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Create Care Plan</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div>
                <label className="text-sm font-medium block mb-1">Enrollment</label>
                <Select value={cpEnrollmentId} onValueChange={setCpEnrollmentId}>
                  <SelectTrigger><SelectValue placeholder="Select enrollment..." /></SelectTrigger>
                  <SelectContent>
                    {enrollments?.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.programType} — {e.status}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium block mb-1">Title</label>
                <Input value={cpTitle} onChange={e => setCpTitle(e.target.value)} placeholder="e.g. CCM Care Plan - Diabetes Management" />
              </div>
              <Button onClick={() => addMut.mutate()} disabled={addMut.isPending || !cpTitle || !cpEnrollmentId} className="w-full">{addMut.isPending ? "Creating..." : "Create Care Plan"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      {!plans?.length ? (
        <div className="text-center py-8">
          <ClipboardList className="w-10 h-10 mx-auto text-slate-300 mb-2" />
          <p className="text-slate-500 text-sm">No care plans yet. Create one to start documenting goals, barriers, and interventions.</p>
        </div>
      ) : (
        <Table>
          <TableHeader><TableRow><TableHead>Title</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {plans.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.title}</TableCell>
                <TableCell><Badge variant={p.status === 'active' ? 'default' : 'secondary'}>{p.status}</Badge></TableCell>
                <TableCell>{p.createdAt ? new Date(p.createdAt).toLocaleDateString() : "—"}</TableCell>
                <TableCell className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => openEditPlan(p)} aria-label="Edit care plan"><Edit className="w-4 h-4 text-blue-500" /></Button>
                  <Button variant="ghost" size="sm" onClick={() => { adminFetch(`/api/clinical/care-plans/${p.id}/export`).then(r => r.text()).then(html => { const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); } }); }} aria-label="Export care plan"><Download className="w-4 h-4 text-green-600" /></Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Dialog open={!!editPlan} onOpenChange={(o) => { if (!o) setEditPlan(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Care Plan</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium block mb-1">Title</label>
              <Input value={cpTitle} onChange={e => setCpTitle(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium block mb-1">Status</label>
              <Select value={cpStatus} onValueChange={setCpStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="revoked">Revoked</SelectItem></SelectContent>
              </Select>
            </div>
            <Button onClick={() => editMut.mutate()} disabled={editMut.isPending} className="w-full">{editMut.isPending ? "Saving..." : "Save Changes"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TimeLogsTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data: logs, isLoading } = useQuery<TimeLog[]>({
    queryKey: ['/api/clinical/patients', id, 'time-logs'],
    queryFn: async () => { const res = await adminFetch(`/api/clinical/patients/${id}/time-logs`); return res.json(); },
  });
  const form = useForm({ defaultValues: { programType: "CCM", durationSeconds: 0, activityType: "care_coordination", logDate: new Date().toISOString().split('T')[0], description: "" } });
  const addMut = useMutation({
    mutationFn: async (vals: any) => { const res = await adminFetch(`/api/clinical/time-logs`, { method: 'POST', body: JSON.stringify({ patientId: parseInt(id), userId: 1, programType: vals.programType, durationSeconds: parseInt(vals.durationSeconds), activityType: vals.activityType, logDate: vals.logDate, description: vals.description }) }); if (!res.ok) throw new Error(await res.text()); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id, 'time-logs'] }); toast({ title: "Time log added" }); setOpen(false); form.reset(); },
    onError: (e: Error) => { toast({ title: "Error", description: e.message, variant: "destructive" }); },
  });

  if (isLoading) return <p>Loading...</p>;
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="font-semibold">Time Logs</h3>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button size="sm"><Plus className="w-4 h-4 mr-1" />Add Time Log</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Log Time</DialogTitle></DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit((v) => addMut.mutate(v))} className="space-y-3">
                <FormField control={form.control} name="programType" render={({ field }) => (<FormItem><FormLabel>Program</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent>{["CCM","PCM","BHI","RPM","RTM","TCM","APCM","AWV"].map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent></Select><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="durationSeconds" render={({ field }) => (<FormItem><FormLabel>Duration (seconds)</FormLabel><FormControl><Input type="number" {...field} onChange={e => field.onChange(e.target.value)} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="activityType" render={({ field }) => (<FormItem><FormLabel>Activity Type</FormLabel><Select onValueChange={field.onChange} value={field.value}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent><SelectItem value="care_coordination">Care Coordination</SelectItem><SelectItem value="phone_call">Phone Call</SelectItem><SelectItem value="documentation">Documentation</SelectItem><SelectItem value="review">Review</SelectItem></SelectContent></Select><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="logDate" render={({ field }) => (<FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Description</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
                <Button type="submit" disabled={addMut.isPending} className="w-full">{addMut.isPending ? "Logging..." : "Log Time"}</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
      {!logs?.length ? <p className="text-slate-500 text-sm py-8 text-center">No time logs recorded yet.</p> : (
        <Table>
          <TableHeader><TableRow><TableHead>Program</TableHead><TableHead>Duration</TableHead><TableHead>Activity</TableHead><TableHead>Description</TableHead><TableHead>Date</TableHead></TableRow></TableHeader>
          <TableBody>
            {logs.map((l) => (
              <TableRow key={l.id}>
                <TableCell className="font-medium">{l.programType}</TableCell>
                <TableCell>{Math.round(l.durationSeconds / 60)} min</TableCell>
                <TableCell className="capitalize">{l.activityType.replace(/_/g, ' ')}</TableCell>
                <TableCell>{l.description || "—"}</TableCell>
                <TableCell>{l.logDate}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

export default function PatientChart() {
  const [, params] = useRoute("/clinical/patients/:id");
  const id = params?.id || "";
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("overview");

  const { data: patient, isLoading } = useQuery<Patient>({
    queryKey: ['/api/clinical/patients', id],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}`);
      return res.json();
    },
    enabled: !!id,
  });

  const computeRiskMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/compute-risk`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['/api/clinical/patients', id] });
      toast({ title: `Risk score updated: ${data.riskScore}/10 (${data.riskLevel})` });
    },
    onError: (e: Error) => toast({ title: "Error computing risk", description: e.message, variant: "destructive" }),
  });

  const { data: smartAlerts } = useQuery<{ alerts: Array<{ type: string; severity: string; message: string; tab?: string }> }>({
    queryKey: ["/api/clinical/patients", id, "smart-alerts"],
    queryFn: () => adminFetch(`/api/clinical/patients/${id}/smart-alerts`).then(r => r.json()),
    enabled: !!id,
    staleTime: 60000,
  });
  const [dismissedAlerts, setDismissedAlerts] = useState<Set<string>>(new Set());
  const visibleAlerts = (smartAlerts?.alerts ?? []).filter(a => !dismissedAlerts.has(a.message));

  if (isLoading) return <div className="p-6"><p>Loading...</p></div>;
  if (!patient) return <div className="p-6"><p>Patient not found.</p></div>;

  return (
    <div className="space-y-6">
      {visibleAlerts.length > 0 && (
        <div className="space-y-2">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.message}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border text-sm ${
                alert.severity === "critical"
                  ? "bg-red-50 border-red-200 text-red-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              <AlertTriangle className={`w-4 h-4 shrink-0 ${alert.severity === "critical" ? "text-red-500" : "text-amber-500"}`} />
              <span className="flex-1 font-medium">{alert.message}</span>
              {alert.tab && (
                <button onClick={() => setActiveTab(alert.tab!)} className="text-xs underline opacity-80 hover:opacity-100 shrink-0">
                  View
                </button>
              )}
              <button
                onClick={() => setDismissedAlerts(prev => new Set(prev).add(alert.message))}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-4">
        <Link href="/clinical/patients">
          <Button variant="ghost" size="sm"><ArrowLeft className="w-4 h-4 mr-1" />Back</Button>
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">{patient.lastName}, {patient.firstName}</h1>
            {patient.ehrSource === "athenaone" && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-purple-100 text-purple-700 border border-purple-200">
                AthenaOne
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {patient.mrn && <span className="text-sm text-slate-500">MRN: {patient.mrn}</span>}
            {patient.dateOfBirth && <span className="text-sm text-slate-500">DOB: {patient.dateOfBirth}</span>}
            <Badge variant={patient.status === "active" ? "default" : "secondary"}>{patient.status}</Badge>
            {getRiskBadge(patient.riskLevel)}
            {(patient as any).riskScore != null && (
              <span className="text-xs font-mono text-slate-500">Score: {(patient as any).riskScore}/10</span>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => computeRiskMut.mutate()}
              disabled={computeRiskMut.isPending}
              className="h-6 text-xs gap-1 ml-1"
            >
              <RefreshCw className={`w-3 h-3 ${computeRiskMut.isPending ? "animate-spin" : ""}`} />
              {computeRiskMut.isPending ? "Computing..." : "Compute Risk"}
            </Button>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview"><FileText className="w-3.5 h-3.5 mr-1" />Overview</TabsTrigger>
          <TabsTrigger value="conditions"><Heart className="w-3.5 h-3.5 mr-1" />Conditions</TabsTrigger>
          <TabsTrigger value="medications"><Pill className="w-3.5 h-3.5 mr-1" />Medications</TabsTrigger>
          <TabsTrigger value="allergies"><AlertTriangle className="w-3.5 h-3.5 mr-1" />Allergies</TabsTrigger>
          <TabsTrigger value="vitals"><Activity className="w-3.5 h-3.5 mr-1" />Vitals</TabsTrigger>
          <TabsTrigger value="insurance"><Shield className="w-3.5 h-3.5 mr-1" />Insurance</TabsTrigger>
          <TabsTrigger value="procedures"><Scissors className="w-3.5 h-3.5 mr-1" />Procedures</TabsTrigger>
          <TabsTrigger value="immunizations"><Syringe className="w-3.5 h-3.5 mr-1" />Immunizations</TabsTrigger>
          <TabsTrigger value="labs"><FlaskConical className="w-3.5 h-3.5 mr-1" />Labs</TabsTrigger>
          <TabsTrigger value="screenings"><Stethoscope className="w-3.5 h-3.5 mr-1" />Screenings</TabsTrigger>
          <TabsTrigger value="enrollments"><ClipboardList className="w-3.5 h-3.5 mr-1" />Enrollments</TabsTrigger>
          <TabsTrigger value="care-plans"><FileText className="w-3.5 h-3.5 mr-1" />Care Plans</TabsTrigger>
          <TabsTrigger value="time-logs"><Clock className="w-3.5 h-3.5 mr-1" />Time Logs</TabsTrigger>
          <TabsTrigger value="sdoh"><Home className="w-3.5 h-3.5 mr-1" />SDOH</TabsTrigger>
          <TabsTrigger value="acp"><ScrollText className="w-3.5 h-3.5 mr-1" />ACP</TabsTrigger>
          <TabsTrigger value="referrals"><Send className="w-3.5 h-3.5 mr-1" />Referrals</TabsTrigger>
          <TabsTrigger value="rpm"><Zap className="w-3.5 h-3.5 mr-1" />RPM</TabsTrigger>
          <TabsTrigger value="team-notes"><MessageSquare className="w-3.5 h-3.5 mr-1" />Team Notes</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><OverviewTab patient={patient} id={id} /></TabsContent>
        <TabsContent value="conditions"><ConditionsTab id={id} /></TabsContent>
        <TabsContent value="medications"><MedicationsTab id={id} /></TabsContent>
        <TabsContent value="allergies"><AllergiesTab id={id} /></TabsContent>
        <TabsContent value="vitals"><VitalsTab id={id} /></TabsContent>
        <TabsContent value="insurance"><InsuranceTab id={id} /></TabsContent>
        <TabsContent value="procedures"><ProceduresTab id={id} /></TabsContent>
        <TabsContent value="immunizations"><ImmunizationsTab id={id} /></TabsContent>
        <TabsContent value="labs"><LabResultsTab id={id} /></TabsContent>
        <TabsContent value="screenings"><ScreeningsTab id={id} /></TabsContent>
        <TabsContent value="enrollments"><EnrollmentsTab id={id} patient={patient} /></TabsContent>
        <TabsContent value="care-plans"><CarePlansTab id={id} /></TabsContent>
        <TabsContent value="time-logs"><TimeLogsTab id={id} /></TabsContent>
        <TabsContent value="sdoh"><SDOHTab id={id} /></TabsContent>
        <TabsContent value="acp"><ACPTab id={id} /></TabsContent>
        <TabsContent value="referrals"><ReferralsTab id={id} /></TabsContent>
        <TabsContent value="rpm"><RpmTab id={id} /></TabsContent>
        <TabsContent value="team-notes"><TeamNotesTab id={id} /></TabsContent>
      </Tabs>
    </div>
  );
}

// ─── SDOH Screening Tab ──────────────────────────────────────────────────────

const SDOH_DOMAINS = [
  {
    key: "foodInsecurity" as const,
    notesKey: "foodNotes" as const,
    label: "Food Insecurity",
    question: "Within the past 12 months, did you worry that your food would run out before you could get more?",
    zCode: "Z59.41",
    zLabel: "Food insecurity",
    icon: Apple,
    color: "orange",
  },
  {
    key: "housingInsecurity" as const,
    notesKey: "housingNotes" as const,
    label: "Housing Instability",
    question: "Do you have concerns about your housing situation (eviction, unsafe conditions, homelessness)?",
    zCode: "Z59.10",
    zLabel: "Inadequate housing",
    icon: Home,
    color: "amber",
  },
  {
    key: "transportationNeeds" as const,
    notesKey: "transportationNotes" as const,
    label: "Transportation",
    question: "Do you have reliable transportation to medical appointments and essential errands?",
    zCode: "Z59.82",
    zLabel: "Transportation insecurity",
    icon: Truck,
    color: "blue",
  },
  {
    key: "utilityDifficulties" as const,
    notesKey: "utilityNotes" as const,
    label: "Utility Difficulties",
    question: "In the past 12 months, have you had trouble paying for utilities (heat, electricity, phone)?",
    zCode: "Z59.89",
    zLabel: "Utility insecurity",
    icon: Zap,
    color: "yellow",
  },
  {
    key: "interpersonalSafety" as const,
    notesKey: "safetyNotes" as const,
    label: "Interpersonal Safety",
    question: "Do you feel safe in your current living situation and relationships?",
    zCode: "Z63.0",
    zLabel: "Problems in relationship with spouse or partner",
    icon: ShieldAlert,
    color: "red",
  },
] as const;

type DomainResponse = "yes" | "no" | "unsure" | "declined" | "";

interface SdohFormState {
  foodInsecurity: DomainResponse;
  foodNotes: string;
  housingInsecurity: DomainResponse;
  housingNotes: string;
  transportationNeeds: DomainResponse;
  transportationNotes: string;
  utilityDifficulties: DomainResponse;
  utilityNotes: string;
  interpersonalSafety: DomainResponse;
  safetyNotes: string;
  interventions: string;
}

const EMPTY_SDOH_FORM: SdohFormState = {
  foodInsecurity: "", foodNotes: "",
  housingInsecurity: "", housingNotes: "",
  transportationNeeds: "", transportationNotes: "",
  utilityDifficulties: "", utilityNotes: "",
  interpersonalSafety: "", safetyNotes: "",
  interventions: "",
};

function computeZCodes(form: SdohFormState): string {
  const codes: string[] = [];
  if (form.foodInsecurity === "yes") codes.push("Z59.41");
  if (form.housingInsecurity === "yes") codes.push("Z59.10");
  if (form.transportationNeeds === "yes") codes.push("Z59.82");
  if (form.utilityDifficulties === "yes") codes.push("Z59.89");
  if (form.interpersonalSafety === "yes") codes.push("Z63.0");
  return codes.join(", ");
}

function computeOverallStatus(form: SdohFormState): string {
  const responses = [form.foodInsecurity, form.housingInsecurity, form.transportationNeeds, form.utilityDifficulties, form.interpersonalSafety];
  if (responses.every(r => r === "")) return "pending";
  if (responses.some(r => r === "yes")) return "needs_intervention";
  if (responses.every(r => r === "declined")) return "declined";
  if (responses.some(r => r === "" || r === "unsure")) return "pending";
  return "no_concerns";
}

function sdohToForm(a: SdohAssessment): SdohFormState {
  return {
    foodInsecurity: (a.foodInsecurity as DomainResponse) || "",
    foodNotes: a.foodNotes || "",
    housingInsecurity: (a.housingInsecurity as DomainResponse) || "",
    housingNotes: a.housingNotes || "",
    transportationNeeds: (a.transportationNeeds as DomainResponse) || "",
    transportationNotes: a.transportationNotes || "",
    utilityDifficulties: (a.utilityDifficulties as DomainResponse) || "",
    utilityNotes: a.utilityNotes || "",
    interpersonalSafety: (a.interpersonalSafety as DomainResponse) || "",
    safetyNotes: a.safetyNotes || "",
    interventions: a.interventions || "",
  };
}

const STATUS_BADGE: Record<string, string> = {
  no_concerns: "bg-green-100 text-green-800 border-green-200",
  needs_intervention: "bg-red-100 text-red-800 border-red-200",
  pending: "bg-yellow-100 text-yellow-800 border-yellow-200",
  declined: "bg-slate-100 text-slate-700 border-slate-200",
};
const STATUS_LABEL: Record<string, string> = {
  no_concerns: "No Concerns",
  needs_intervention: "Needs Intervention",
  pending: "Screening Pending",
  declined: "Declined",
};

const RESP_BTN = (val: DomainResponse, current: DomainResponse, onClick: () => void) => {
  const active = val === current;
  const styles: Record<DomainResponse, string> = {
    yes: active ? "bg-red-500 text-white border-red-500" : "border-slate-200 text-slate-600 hover:bg-red-50",
    no: active ? "bg-green-500 text-white border-green-500" : "border-slate-200 text-slate-600 hover:bg-green-50",
    unsure: active ? "bg-amber-400 text-white border-amber-400" : "border-slate-200 text-slate-600 hover:bg-amber-50",
    declined: active ? "bg-slate-500 text-white border-slate-500" : "border-slate-200 text-slate-600 hover:bg-slate-50",
    "": "border-slate-200 text-slate-600",
  };
  const icons: Record<DomainResponse, typeof CheckCircle2> = {
    yes: XCircle,
    no: CheckCircle2,
    unsure: HelpCircle,
    declined: MinusCircle,
    "": HelpCircle,
  };
  const labels: Record<DomainResponse, string> = { yes: "Yes", no: "No", unsure: "Unsure", declined: "Declined", "": "" };
  const Icon = icons[val];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors ${styles[val]}`}
    >
      <Icon className="w-3.5 h-3.5" />{labels[val]}
    </button>
  );
};

function SDOHTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<SdohFormState>(EMPTY_SDOH_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);

  const { data: assessments = [], isLoading } = useQuery<SdohAssessment[]>({
    queryKey: ["/api/clinical/patients", id, "sdoh"],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/sdoh`);
      if (!res.ok) return [];
      return res.json();
    },
  });

  const latest = assessments[0] || null;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        zCodes: computeZCodes(form),
        overallStatus: computeOverallStatus(form),
      };
      if (editingId) {
        const res = await adminFetch(`/api/clinical/sdoh/${editingId}`, { method: "PUT", body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      } else {
        const res = await adminFetch(`/api/clinical/patients/${id}/sdoh`, { method: "POST", body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "sdoh"] });
      toast({ title: "SDOH assessment saved" });
      setEditing(false);
      setEditingId(null);
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function startNew() {
    setForm(EMPTY_SDOH_FORM);
    setEditingId(null);
    setEditing(true);
  }

  function startEdit(a: SdohAssessment) {
    setForm(sdohToForm(a));
    setEditingId(a.id);
    setEditing(true);
  }

  function setDomain(key: keyof SdohFormState, val: string) {
    setForm(prev => ({ ...prev, [key]: val }));
  }

  if (isLoading) return <div className="p-6 text-slate-500 text-sm">Loading SDOH data...</div>;

  return (
    <div className="space-y-4 mt-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-900">Social Determinants of Health Screening</h3>
          <p className="text-xs text-slate-500 mt-0.5">CMS-mandated 5-domain screening · Effective January 2025</p>
        </div>
        {!editing && (
          <Button size="sm" onClick={startNew} className="gap-1">
            <Plus className="w-4 h-4" /> New Assessment
          </Button>
        )}
      </div>

      {/* Current Status Banner */}
      {!editing && latest && (
        <div className={`flex items-center gap-3 px-4 py-2.5 rounded-lg border ${STATUS_BADGE[latest.overallStatus || "pending"]}`}>
          <span className="text-sm font-semibold">{STATUS_LABEL[latest.overallStatus || "pending"]}</span>
          {latest.zCodes && (
            <span className="text-xs font-mono opacity-75">Z-codes: {latest.zCodes}</span>
          )}
          <span className="ml-auto text-xs opacity-60">
            Last screened: {latest.assessedAt ? new Date(latest.assessedAt).toLocaleDateString() : "—"}
          </span>
          <Button size="sm" variant="outline" onClick={() => startEdit(latest)} className="gap-1 h-7 text-xs border-current">
            <Edit className="w-3 h-3" /> Edit
          </Button>
        </div>
      )}

      {/* No assessment yet */}
      {!editing && !latest && (
        <Card className="border-dashed border-amber-300 bg-amber-50">
          <CardContent className="p-5 text-center">
            <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-amber-800">No SDOH screening on record</p>
            <p className="text-xs text-amber-600 mt-1">CMS requires screening across 5 domains for all Medicare/Medicaid patients. Click "New Assessment" to begin.</p>
          </CardContent>
        </Card>
      )}

      {/* Assessment Form */}
      {editing && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{editingId ? "Edit Assessment" : "New SDOH Screening"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {SDOH_DOMAINS.map(domain => {
              const Icon = domain.icon;
              const val = form[domain.key] as DomainResponse;
              const notes = form[domain.notesKey] as string;
              return (
                <div key={domain.key} className="border border-slate-200 rounded-lg p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <Icon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-slate-800">{domain.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{domain.question}</p>
                    </div>
                    {val === "yes" && (
                      <Badge className="text-[10px] bg-red-100 text-red-700 border-red-200 shrink-0">
                        {domain.zCode} · {domain.zLabel}
                      </Badge>
                    )}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {(["yes", "no", "unsure", "declined"] as DomainResponse[]).map(r =>
                      RESP_BTN(r, val, () => setDomain(domain.key, r))
                    )}
                  </div>
                  {(val === "yes" || val === "unsure") && (
                    <Textarea
                      placeholder={`Notes for ${domain.label.toLowerCase()}...`}
                      rows={2}
                      value={notes}
                      className="text-xs"
                      onChange={e => setDomain(domain.notesKey, e.target.value)}
                    />
                  )}
                </div>
              );
            })}

            {/* Z-codes preview */}
            {computeZCodes(form) && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <p className="text-xs font-medium text-slate-600 mb-1">Auto-generated ICD-10 Z-codes</p>
                <p className="text-xs font-mono text-slate-800">{computeZCodes(form)}</p>
              </div>
            )}

            {/* Interventions */}
            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Interventions / Referrals</label>
              <Textarea
                placeholder="Document interventions, community referrals, resources provided..."
                rows={3}
                value={form.interventions}
                onChange={e => setDomain("interventions", e.target.value)}
              />
            </div>

            <div className="flex gap-3 pt-2">
              <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="gap-1">
                <Save className="w-4 h-4" />{saveMutation.isPending ? "Saving..." : "Save Assessment"}
              </Button>
              <Button variant="outline" onClick={() => { setEditing(false); setEditingId(null); }}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assessment History */}
      {assessments.length > 1 && (
        <div>
          <h4 className="text-sm font-medium text-slate-700 mb-2">Previous Assessments</h4>
          <div className="space-y-2">
            {assessments.slice(1).map(a => (
              <div key={a.id} className="flex items-center gap-3 px-3 py-2 border border-slate-200 rounded-lg text-xs text-slate-600">
                <span className={`px-2 py-0.5 rounded-full border font-medium ${STATUS_BADGE[a.overallStatus || "pending"]}`}>
                  {STATUS_LABEL[a.overallStatus || "pending"]}
                </span>
                <span>{a.assessedAt ? new Date(a.assessedAt).toLocaleDateString() : "—"}</span>
                {a.zCodes && <span className="font-mono text-slate-400">{a.zCodes}</span>}
                <Button size="sm" variant="ghost" onClick={() => startEdit(a)} className="ml-auto h-6 text-xs gap-1">
                  <Edit className="w-3 h-3" /> View
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Advanced Care Planning (ACP) Tab ────────────────────────────────────────

const CODE_STATUS_OPTIONS = [
  { value: "full_code", label: "Full Code" },
  { value: "dnr", label: "DNR — Do Not Resuscitate" },
  { value: "dni", label: "DNI — Do Not Intubate" },
  { value: "dnr_dni", label: "DNR/DNI" },
  { value: "comfort_care", label: "Comfort Care Only" },
  { value: "limited", label: "Limited Interventions" },
];

const DIRECTIVE_STATUS_OPTIONS = [
  { value: "on_file", label: "On File" },
  { value: "not_on_file", label: "Not On File" },
  { value: "pending", label: "Pending" },
  { value: "unknown", label: "Unknown" },
];

const POLST_STATUS_OPTIONS = [
  { value: "completed", label: "Completed" },
  { value: "not_completed", label: "Not Completed" },
  { value: "declined", label: "Patient Declined" },
  { value: "unknown", label: "Unknown" },
];

function codeStatusBadge(val: string | null | undefined) {
  if (!val || val === "full_code") return <Badge className="bg-green-100 text-green-800 border-green-200">Full Code</Badge>;
  if (val === "comfort_care") return <Badge className="bg-purple-100 text-purple-800 border-purple-200">Comfort Care</Badge>;
  return <Badge className="bg-red-100 text-red-800 border-red-200">{CODE_STATUS_OPTIONS.find(o => o.value === val)?.label || val}</Badge>;
}

function ACPTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<AcpRecord>>({});

  const { data: record, isLoading } = useQuery<AcpRecord | null>({
    queryKey: ["/api/clinical/patients", id, "acp"],
    queryFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/acp`);
      if (!res.ok) return null;
      return res.json();
    },
  });

  const saveMut = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${id}/acp`, {
        method: "PUT",
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", id, "acp"] });
      toast({ title: "ACP record saved" });
      setEditing(false);
    },
    onError: (e: Error) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  function startEdit() {
    setForm(record || {});
    setEditing(true);
  }

  function setField(key: keyof AcpRecord, val: string) {
    setForm(prev => ({ ...prev, [key]: val }));
  }

  if (isLoading) return <div className="p-6 text-slate-500 text-sm">Loading ACP data...</div>;

  const display = record;

  return (
    <div className="space-y-4 mt-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-slate-900">Advanced Care Planning</h3>
          <p className="text-xs text-slate-500 mt-0.5">Code status, advance directives, healthcare proxy, and goals of care</p>
        </div>
        {!editing && (
          <Button size="sm" onClick={startEdit} className="gap-1">
            {display ? <><Edit className="w-4 h-4" /> Edit</> : <><Plus className="w-4 h-4" /> Add ACP Record</>}
          </Button>
        )}
      </div>

      {/* View Mode */}
      {!editing && display && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Code Status & Directives</CardTitle></CardHeader>
            <CardContent className="px-4 pb-4 space-y-3">
              <div>
                <p className="text-xs text-slate-500 mb-1">Code Status</p>
                {codeStatusBadge(display.codeStatus)}
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">Advance Directive</p>
                <p className="text-sm font-medium">{DIRECTIVE_STATUS_OPTIONS.find(o => o.value === display.advanceDirectiveStatus)?.label || "Unknown"}</p>
                {display.advanceDirectiveType && <p className="text-xs text-slate-400">{display.advanceDirectiveType}{display.advanceDirectiveDate ? ` · ${new Date(display.advanceDirectiveDate).toLocaleDateString()}` : ""}</p>}
              </div>
              <div>
                <p className="text-xs text-slate-500 mb-1">POLST</p>
                <p className="text-sm">{POLST_STATUS_OPTIONS.find(o => o.value === display.polstStatus)?.label || "Unknown"}</p>
                {display.polstDate && <p className="text-xs text-slate-400">{new Date(display.polstDate).toLocaleDateString()}</p>}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Healthcare Proxy</CardTitle></CardHeader>
            <CardContent className="px-4 pb-4 space-y-2">
              {display.healthcareProxyName ? (
                <>
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-slate-400" />
                    <div>
                      <p className="text-sm font-medium">{display.healthcareProxyName}</p>
                      {display.healthcareProxyRelationship && <p className="text-xs text-slate-400">{display.healthcareProxyRelationship}</p>}
                    </div>
                  </div>
                  {display.healthcareProxyPhone && <p className="text-sm text-slate-600">{display.healthcareProxyPhone}</p>}
                </>
              ) : (
                <p className="text-sm text-slate-400 italic">No healthcare proxy on record</p>
              )}
            </CardContent>
          </Card>

          {(display.goalsOfCareSummary || display.goalsOfCareDate) && (
            <Card className="md:col-span-2">
              <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Goals of Care</CardTitle></CardHeader>
              <CardContent className="px-4 pb-4">
                {display.goalsOfCareDate && <p className="text-xs text-slate-400 mb-1">Conversation date: {new Date(display.goalsOfCareDate).toLocaleDateString()}</p>}
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{display.goalsOfCareSummary || "—"}</p>
              </CardContent>
            </Card>
          )}

          {display.notes && (
            <Card className="md:col-span-2">
              <CardHeader className="pb-2 pt-4 px-4"><CardTitle className="text-sm">Notes</CardTitle></CardHeader>
              <CardContent className="px-4 pb-4">
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{display.notes}</p>
              </CardContent>
            </Card>
          )}

          <div className="md:col-span-2 flex gap-4 text-xs text-slate-400">
            {display.lastReviewDate && <span>Last reviewed: {new Date(display.lastReviewDate).toLocaleDateString()}</span>}
            {display.nextReviewDate && <span>Next review: {new Date(display.nextReviewDate).toLocaleDateString()}</span>}
          </div>
        </div>
      )}

      {/* No record */}
      {!editing && !display && (
        <Card className="border-dashed border-blue-300 bg-blue-50">
          <CardContent className="p-5 text-center">
            <ScrollText className="w-8 h-8 text-blue-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-blue-800">No ACP record on file</p>
            <p className="text-xs text-blue-600 mt-1">Document code status, advance directives, healthcare proxy, and goals of care conversations.</p>
          </CardContent>
        </Card>
      )}

      {/* Edit Form */}
      {editing && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">ACP Record</CardTitle></CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Code Status */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Code Status</label>
                <Select value={form.codeStatus || "full_code"} onValueChange={v => setField("codeStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CODE_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              {/* Advance Directive */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Advance Directive Status</label>
                <Select value={form.advanceDirectiveStatus || "unknown"} onValueChange={v => setField("advanceDirectiveStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{DIRECTIVE_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Directive Type (e.g., Living Will, POLST)</label>
                <Input placeholder="e.g., Living Will" value={form.advanceDirectiveType || ""} onChange={e => setField("advanceDirectiveType", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Directive Date</label>
                <Input type="date" value={form.advanceDirectiveDate || ""} onChange={e => setField("advanceDirectiveDate", e.target.value)} />
              </div>

              {/* POLST */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">POLST Status</label>
                <Select value={form.polstStatus || "unknown"} onValueChange={v => setField("polstStatus", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{POLST_STATUS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">POLST Date</label>
                <Input type="date" value={form.polstDate || ""} onChange={e => setField("polstDate", e.target.value)} />
              </div>

              {/* Healthcare Proxy */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Healthcare Proxy Name</label>
                <Input placeholder="Full name" value={form.healthcareProxyName || ""} onChange={e => setField("healthcareProxyName", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Proxy Relationship</label>
                <Input placeholder="e.g., Spouse, Child, Sibling" value={form.healthcareProxyRelationship || ""} onChange={e => setField("healthcareProxyRelationship", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Proxy Phone</label>
                <Input placeholder="(555) 555-5555" value={form.healthcareProxyPhone || ""} onChange={e => setField("healthcareProxyPhone", e.target.value)} />
              </div>

              {/* Goals of Care */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Goals of Care Conversation Date</label>
                <Input type="date" value={form.goalsOfCareDate || ""} onChange={e => setField("goalsOfCareDate", e.target.value)} />
              </div>

              {/* Review Dates */}
              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Last Review Date</label>
                <Input type="date" value={form.lastReviewDate || ""} onChange={e => setField("lastReviewDate", e.target.value)} />
              </div>

              <div>
                <label className="text-sm font-medium text-slate-700 block mb-1.5">Next Review Date</label>
                <Input type="date" value={form.nextReviewDate || ""} onChange={e => setField("nextReviewDate", e.target.value)} />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Goals of Care Summary</label>
              <Textarea placeholder="Document the patient's goals, wishes, and values discussed..." rows={3} value={form.goalsOfCareSummary || ""} onChange={e => setField("goalsOfCareSummary", e.target.value)} />
            </div>

            <div>
              <label className="text-sm font-medium text-slate-700 block mb-1.5">Additional Notes</label>
              <Textarea placeholder="Any additional clinical notes..." rows={2} value={form.notes || ""} onChange={e => setField("notes", e.target.value)} />
            </div>

            <div className="flex gap-3 pt-1">
              <Button onClick={() => saveMut.mutate()} disabled={saveMut.isPending} className="gap-1">
                <Save className="w-4 h-4" />{saveMut.isPending ? "Saving..." : "Save ACP Record"}
              </Button>
              <Button variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// ─── Team Notes / Handoff Notes Tab ──────────────────────────────────────────

interface CareTeamMessage {
  id: number;
  patientId: number;
  authorId: number;
  authorName: string;
  message: string;
  messageType: string;
  isPinned: boolean;
  createdAt: string;
}

const MESSAGE_TYPES = [
  { value: "note", label: "Note", color: "bg-slate-100 text-slate-700" },
  { value: "handoff", label: "Handoff", color: "bg-blue-100 text-blue-700" },
  { value: "alert", label: "Alert", color: "bg-red-100 text-red-700" },
  { value: "follow-up", label: "Follow-up", color: "bg-amber-100 text-amber-700" },
];

function TypeBadge({ type }: { type: string }) {
  const t = MESSAGE_TYPES.find(m => m.value === type) ?? MESSAGE_TYPES[0];
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${t.color}`}>{t.label}</span>;
}

function TeamNotesTab({ id }: { id: string }) {
  const { toast } = useToast();
  const patientId = parseInt(id);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("note");

  const { data: messages = [], isLoading } = useQuery<CareTeamMessage[]>({
    queryKey: ["/api/clinical/patients", patientId, "messages"],
    queryFn: () => adminFetch(`/api/clinical/patients/${patientId}/messages`).then(r => r.json()),
  });

  const postMutation = useMutation({
    mutationFn: async () => {
      const res = await adminFetch(`/api/clinical/patients/${patientId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: message.trim(), messageType }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setMessage("");
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to post note", description: err.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (msgId: number) => {
      const res = await adminFetch(`/api/clinical/messages/${msgId}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to delete note", description: err.message, variant: "destructive" });
    },
  });

  const pinMutation = useMutation({
    mutationFn: async ({ msgId, isPinned }: { msgId: number; isPinned: boolean }) => {
      const res = await adminFetch(`/api/clinical/messages/${msgId}/pin`, {
        method: "PUT",
        body: JSON.stringify({ isPinned }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/patients", patientId, "messages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Failed to pin note", description: err.message, variant: "destructive" });
    },
  });

  const pinned = messages.filter(m => m.isPinned);
  const unpinned = messages.filter(m => !m.isPinned);

  function formatRelative(dateStr: string) {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diff < 60) return "just now";
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return d.toLocaleDateString();
  }

  function MessageCard({ msg }: { msg: CareTeamMessage }) {
    return (
      <div className={`p-3 rounded-lg border ${msg.isPinned ? "border-amber-200 bg-amber-50" : "border-slate-100 bg-white"}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-800">{msg.authorName}</span>
            <TypeBadge type={msg.messageType} />
            {msg.isPinned && <Pin className="w-3 h-3 text-amber-500 fill-amber-500" />}
            <span className="text-xs text-slate-400">{formatRelative(msg.createdAt)}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0 text-slate-400 hover:text-amber-600"
              onClick={() => pinMutation.mutate({ msgId: msg.id, isPinned: !msg.isPinned })}
              title={msg.isPinned ? "Unpin" : "Pin"}
            >
              <Pin className={`w-3 h-3 ${msg.isPinned ? "fill-amber-500 text-amber-500" : ""}`} />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 w-6 p-0 text-slate-400 hover:text-red-600"
              onClick={() => deleteMutation.mutate(msg.id)}
              title="Delete"
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        </div>
        <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{msg.message}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 py-4 max-w-2xl">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-blue-600" />
            Care Team Notes & Handoffs
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex gap-2">
            {MESSAGE_TYPES.map(t => (
              <button
                key={t.value}
                onClick={() => setMessageType(t.value)}
                className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                  messageType === t.value
                    ? `${t.color} border-transparent font-semibold`
                    : "border-slate-200 text-slate-500 hover:border-slate-300"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Leave a handoff note, alert, or follow-up for the care team…"
              rows={3}
              className="flex-1 text-sm border border-slate-200 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={e => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && message.trim()) {
                  postMutation.mutate();
                }
              }}
            />
            <Button
              onClick={() => postMutation.mutate()}
              disabled={!message.trim() || postMutation.isPending}
              className="self-end gap-1"
            >
              <Send className="w-4 h-4" />
              Post
            </Button>
          </div>
          <p className="text-xs text-slate-400">Cmd/Ctrl + Enter to post quickly</p>
        </CardContent>
      </Card>

      {isLoading && (
        <div className="text-center py-8 text-slate-400 text-sm">Loading notes…</div>
      )}

      {!isLoading && messages.length === 0 && (
        <div className="text-center py-12 text-slate-400">
          <MessageSquare className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No team notes yet. Be the first to leave a handoff or note.</p>
        </div>
      )}

      {pinned.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 flex items-center gap-1">
            <Pin className="w-3 h-3" /> Pinned
          </p>
          {pinned.map(msg => <MessageCard key={msg.id} msg={msg} />)}
        </div>
      )}

      {unpinned.length > 0 && (
        <div className="space-y-2">
          {pinned.length > 0 && (
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">All Notes</p>
          )}
          {unpinned.map(msg => <MessageCard key={msg.id} msg={msg} />)}
        </div>
      )}
    </div>
  );
}