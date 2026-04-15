/**
 * VisitNotes Component
 *
 * SOAP-format visit documentation panel for providers to complete
 * during or after a video visit. Integrates with the encounter record.
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Save, Loader2, CheckCircle2, FileText,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface VisitNotesProps {
  roomId: number;
}

interface NotesData {
  chiefComplaint: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  icdCodes: string[];
  cptCodes: string[];
  followUpDate: string;
  followUpNotes: string;
}

export default function VisitNotes({ roomId }: VisitNotesProps) {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [notes, setNotes] = useState<NotesData>({
    chiefComplaint: "",
    subjective: "",
    objective: "",
    assessment: "",
    plan: "",
    icdCodes: [],
    cptCodes: [],
    followUpDate: "",
    followUpNotes: "",
  });
  const [icdInput, setIcdInput] = useState("");
  const [cptInput, setCptInput] = useState("");

  // Load existing notes
  const { isLoading } = useQuery({
    queryKey: ["/api/telehealth/rooms", roomId, "notes"],
    queryFn: async () => {
      const res = await fetch(`/api/telehealth/rooms/${roomId}/notes`);
      const data = await res.json();
      if (data) {
        setNotes({
          chiefComplaint: data.chief_complaint || "",
          subjective: data.subjective || "",
          objective: data.objective || "",
          assessment: data.assessment || "",
          plan: data.plan || "",
          icdCodes: data.icd_codes || [],
          cptCodes: data.cpt_codes || [],
          followUpDate: data.follow_up_date || "",
          followUpNotes: data.follow_up_notes || "",
        });
      }
      return data;
    },
  });

  // Save notes mutation
  const saveMutation = useMutation({
    mutationFn: async (data: NotesData) => {
      const res = await fetch(`/api/telehealth/rooms/${roomId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to save");
      return res.json();
    },
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      queryClient.invalidateQueries({ queryKey: ["/api/telehealth/rooms", roomId, "notes"] });
    },
  });

  const addIcdCode = () => {
    if (icdInput.trim()) {
      setNotes(prev => ({ ...prev, icdCodes: [...prev.icdCodes, icdInput.trim()] }));
      setIcdInput("");
    }
  };

  const addCptCode = () => {
    if (cptInput.trim()) {
      setNotes(prev => ({ ...prev, cptCodes: [...prev.cptCodes, cptInput.trim()] }));
      setCptInput("");
    }
  };

  const updateField = (field: keyof NotesData, value: string) => {
    setNotes(prev => ({ ...prev, [field]: value }));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 max-w-3xl mx-auto">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <FileText className="h-5 w-5" /> Visit Notes
        </h2>
        <Button
          onClick={() => saveMutation.mutate(notes)}
          disabled={saveMutation.isPending}
        >
          {saveMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : saved ? (
            <CheckCircle2 className="h-4 w-4 mr-2 text-green-500" />
          ) : (
            <Save className="h-4 w-4 mr-2" />
          )}
          {saved ? "Saved" : "Save Notes"}
        </Button>
      </div>

      {/* Chief Complaint */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Chief Complaint</CardTitle>
        </CardHeader>
        <CardContent>
          <Input
            value={notes.chiefComplaint}
            onChange={(e) => updateField("chiefComplaint", e.target.value)}
            placeholder="Patient's primary reason for visit"
          />
        </CardContent>
      </Card>

      {/* SOAP Notes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Subjective</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            value={notes.subjective}
            onChange={(e) => updateField("subjective", e.target.value)}
            placeholder="Patient's description of symptoms, history, and concerns..."
            rows={4}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Objective</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            value={notes.objective}
            onChange={(e) => updateField("objective", e.target.value)}
            placeholder="Clinical observations, vital signs, examination findings..."
            rows={4}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Assessment</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            value={notes.assessment}
            onChange={(e) => updateField("assessment", e.target.value)}
            placeholder="Clinical assessment and diagnosis..."
            rows={3}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Plan</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            value={notes.plan}
            onChange={(e) => updateField("plan", e.target.value)}
            placeholder="Treatment plan, medications, referrals, follow-up..."
            rows={4}
          />
        </CardContent>
      </Card>

      {/* Coding */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Diagnosis & Procedure Codes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs">ICD-10 Codes</Label>
            <div className="flex gap-2 mt-1">
              <Input
                value={icdInput}
                onChange={(e) => setIcdInput(e.target.value)}
                placeholder="e.g., E11.9"
                className="flex-1"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addIcdCode(); } }}
              />
              <Button variant="outline" size="sm" onClick={addIcdCode}>Add</Button>
            </div>
            {notes.icdCodes.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {notes.icdCodes.map((code, i) => (
                  <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 text-xs rounded">
                    {code}
                    <button
                      className="hover:text-red-600"
                      onClick={() => setNotes(prev => ({ ...prev, icdCodes: prev.icdCodes.filter((_, j) => j !== i) }))}
                      aria-label={`Remove ${code}`}
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div>
            <Label className="text-xs">CPT Codes</Label>
            <div className="flex gap-2 mt-1">
              <Input
                value={cptInput}
                onChange={(e) => setCptInput(e.target.value)}
                placeholder="e.g., 99214"
                className="flex-1"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCptCode(); } }}
              />
              <Button variant="outline" size="sm" onClick={addCptCode}>Add</Button>
            </div>
            {notes.cptCodes.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {notes.cptCodes.map((code, i) => (
                  <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 bg-green-50 text-green-700 text-xs rounded">
                    {code}
                    <button
                      className="hover:text-red-600"
                      onClick={() => setNotes(prev => ({ ...prev, cptCodes: prev.cptCodes.filter((_, j) => j !== i) }))}
                      aria-label={`Remove ${code}`}
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Follow-up */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Follow-Up</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs">Follow-Up Date</Label>
            <Input
              type="date"
              value={notes.followUpDate}
              onChange={(e) => updateField("followUpDate", e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label className="text-xs">Follow-Up Notes</Label>
            <Textarea
              value={notes.followUpNotes}
              onChange={(e) => updateField("followUpNotes", e.target.value)}
              placeholder="Instructions for follow-up..."
              rows={2}
              className="mt-1"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
