/**
 * Consent Tab — Patient Chart
 * Allows staff to record patient consent (verbal or electronic with drawn signature).
 * Displays consent history and allows revocation.
 */
import { useState, useRef, useEffect } from "react";
import { getAdminToken, getAdminUser } from "@/lib/admin-auth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/dialog";
import {
  CheckCircle, XCircle, PenLine, Mic, FileText,
  AlertTriangle, Trash2, Plus, RotateCcw
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

interface ConsentRecord {
  id: number;
  patientId: number;
  practiceId: number;
  consentType: string;
  method: string;
  signatureData: string | null;
  signedAt: string | null;
  signedByName: string | null;
  witnessedBy: number | null;
  isActive: number;
  revokedAt: string | null;
  notes: string | null;
  createdAt: string;
}

interface ConsentTemplate {
  type: string;
  title: string;
}

interface ConsentTabProps {
  patientId: number;
  patientName?: string;
}

const CONSENT_TYPE_LABELS: Record<string, string> = {
  ccm_enrollment: "CCM Enrollment",
  rpm_enrollment: "RPM Enrollment",
  hipaa_notice: "HIPAA Notice",
  general: "General Treatment",
  telehealth: "Telehealth",
  data_sharing: "Data Sharing",
};

const METHOD_ICONS: Record<string, React.ReactNode> = {
  verbal: <Mic className="w-3.5 h-3.5" />,
  electronic: <PenLine className="w-3.5 h-3.5" />,
  written: <FileText className="w-3.5 h-3.5" />,
};

export function ConsentTab({ patientId, patientName }: ConsentTabProps) {
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [templates, setTemplates] = useState<ConsentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [consentType, setConsentType] = useState("ccm_enrollment");
  const [method, setMethod] = useState("verbal");
  const [signedByName, setSignedByName] = useState(patientName || "");
  const [notes, setNotes] = useState("");
  const [templateBody, setTemplateBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSig, setHasSig] = useState(false);
  const { toast } = useToast();

  const getAuthHeader = () => {
    const token = getAdminToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchConsents = async () => {
    try {
      const res = await fetch(`/api/clinical/patients/${patientId}/consents`, {
        headers: getAuthHeader() as any,
      });
      const data = await res.json();
      setConsents(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to load consents", e);
    } finally {
      setLoading(false);
    }
  };

  const fetchTemplates = async () => {
    try {
      const res = await fetch("/api/clinical/consent-templates", {
        headers: getAuthHeader() as any,
      });
      const data = await res.json();
      setTemplates(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to load templates", e);
    }
  };

  const fetchTemplateBody = async (type: string) => {
    try {
      const res = await fetch(`/api/clinical/consent-templates/${type}`, {
        headers: getAuthHeader() as any,
      });
      const data = await res.json();
      setTemplateBody(data.body || "");
    } catch (e) {
      setTemplateBody("");
    }
  };

  useEffect(() => {
    fetchConsents();
    fetchTemplates();
  }, [patientId]);

  useEffect(() => {
    if (showDialog) fetchTemplateBody(consentType);
  }, [consentType, showDialog]);

  // ── Canvas drawing ────────────────────────────────────────────────────────

  const getPos = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if ("touches" in e) {
      const touch = e.touches[0];
      return { x: (touch.clientX - rect.left) * scaleX, y: (touch.clientY - rect.top) * scaleY };
    }
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const startDraw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#1e293b";
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasSig(true);
  };

  const endDraw = () => setIsDrawing(false);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSig(false);
  };

  // ── Submit consent ────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!signedByName.trim()) {
      setError("Patient or representative name is required.");
      return;
    }
    if (method === "electronic" && !hasSig) {
      setError("Please draw a signature before submitting.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      let signatureData: string | undefined;
      if (method === "electronic" && canvasRef.current) {
        signatureData = canvasRef.current.toDataURL("image/png");
      }

      const res = await fetch(`/api/clinical/patients/${patientId}/consents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() as any },
        body: JSON.stringify({
          consentType,
          method,
          signedByName: signedByName.trim(),
          signatureData,
          notes: notes.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to record consent");
      }

      const newConsent = await res.json();
      setConsents(prev => [newConsent, ...prev]);
      setShowDialog(false);
      setNotes("");
      setHasSig(false);
      toast({ title: "Consent Recorded", description: `${CONSENT_TYPE_LABELS[consentType]} consent recorded successfully.` });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Revoke consent ────────────────────────────────────────────────────────

  const handleRevoke = async (consentId: number) => {
    const reason = prompt("Reason for revoking consent (optional):");
    if (reason === null) return; // cancelled

    try {
      const res = await fetch(`/api/clinical/consents/${consentId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...getAuthHeader() as any },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) throw new Error("Failed to revoke consent");
      setConsents(prev => prev.map(c => c.id === consentId ? { ...c, isActive: 0, revokedAt: new Date().toISOString() } : c));
      toast({ title: "Consent Revoked", description: "The consent record has been revoked." });
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-muted-foreground">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mr-2" />
        Loading consents...
      </div>
    );
  }

  return (
    <div className="space-y-4 py-2">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold">Consent Records</h3>
        <Button size="sm" onClick={() => setShowDialog(true)}>
          <Plus className="w-4 h-4 mr-1" />
          Record Consent
        </Button>
      </div>

      {consents.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">No consent records yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {consents.map(c => (
            <Card key={c.id} className={c.isActive === 0 ? "opacity-60" : ""}>
              <CardContent className="pt-4 pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    {c.isActive === 1 ? (
                      <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
                    )}
                    <span className="font-medium text-sm">{CONSENT_TYPE_LABELS[c.consentType] || c.consentType}</span>
                    <Badge variant="outline" className="text-xs flex items-center gap-1">
                      {METHOD_ICONS[c.method]}
                      {c.method}
                    </Badge>
                    {c.isActive === 0 && (
                      <Badge variant="destructive" className="text-xs">Revoked</Badge>
                    )}
                  </div>
                  {c.isActive === 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-500 hover:text-red-700 h-7 px-2"
                      onClick={() => handleRevoke(c.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" />
                      Revoke
                    </Button>
                  )}
                </div>

                <div className="mt-2 text-xs text-muted-foreground space-y-0.5">
                  {c.signedByName && <p>Signed by: <span className="text-slate-700">{c.signedByName}</span></p>}
                  {c.signedAt && <p>Date: <span className="text-slate-700">{format(new Date(c.signedAt), "MMM d, yyyy h:mm a")}</span></p>}
                  {c.revokedAt && <p>Revoked: <span className="text-red-600">{format(new Date(c.revokedAt), "MMM d, yyyy")}</span></p>}
                  {c.notes && <p className="italic">{c.notes}</p>}
                </div>

                {c.signatureData && (
                  <div className="mt-2">
                    <img
                      src={c.signatureData}
                      alt="Patient signature"
                      className="h-12 border rounded bg-white"
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ── Record Consent Dialog ─────────────────────────────────────── */}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Patient Consent</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Consent Type</Label>
                <Select value={consentType} onValueChange={setConsentType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map(t => (
                      <SelectItem key={t.type} value={t.type}>{t.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Collection Method</Label>
                <Select value={method} onValueChange={setMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="verbal">Verbal (Staff Witnessed)</SelectItem>
                    <SelectItem value="electronic">Electronic (Drawn Signature)</SelectItem>
                    <SelectItem value="written">Written (Paper Form)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Consent document text */}
            {templateBody && (
              <div className="bg-slate-50 border rounded-lg p-4 text-xs text-slate-700 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono leading-relaxed">
                {templateBody}
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Patient / Authorized Representative Name *</Label>
              <Input
                value={signedByName}
                onChange={e => setSignedByName(e.target.value)}
                placeholder="Full legal name"
              />
            </div>

            {/* Signature canvas for electronic consent */}
            {method === "electronic" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Signature *</Label>
                  <Button variant="ghost" size="sm" onClick={clearCanvas} className="h-7 text-xs">
                    <RotateCcw className="w-3 h-3 mr-1" />
                    Clear
                  </Button>
                </div>
                <div className="border-2 border-dashed border-slate-300 rounded-lg bg-white">
                  <canvas
                    ref={canvasRef}
                    width={560}
                    height={140}
                    className="w-full touch-none cursor-crosshair rounded-lg"
                    onMouseDown={startDraw}
                    onMouseMove={draw}
                    onMouseUp={endDraw}
                    onMouseLeave={endDraw}
                    onTouchStart={startDraw}
                    onTouchMove={draw}
                    onTouchEnd={endDraw}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {hasSig ? "✓ Signature captured" : "Draw signature above using mouse or touch"}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Notes (optional)</Label>
              <Textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Any additional notes about this consent..."
                className="resize-none h-20 text-sm"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Recording..." : "Record Consent"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
