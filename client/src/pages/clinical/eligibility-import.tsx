/**
 * Patient Eligibility CSV Import Page
 * Allows staff to bulk-import eligible patients from a CSV file.
 * Step 1: Upload CSV and preview results
 * Step 2: Confirm and commit the import
 */
import { useState, useRef } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Upload, FileText, CheckCircle, AlertTriangle, Download, X, Users } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface PreviewResult {
  totalRows: number;
  eligibleCount: number;
  duplicateCount: number;
  errorCount: number;
  errorDetails: string[];
  sampleRow: Record<string, string> | null;
}

interface ImportResult {
  importId: number;
  totalRows: number;
  created: number;
  duplicates: number;
  errors: number;
  errorDetails: string[];
}

type Step = "upload" | "preview" | "importing" | "done";

export default function EligibilityImportPage() {
  const [step, setStep] = useState<Step>("upload");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const getAuthHeader = () => {
    const token = getAdminToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Only CSV files are supported.");
      return;
    }
    setSelectedFile(file);
    setError("");
    setPreview(null);
  };

  const handlePreview = async () => {
    if (!selectedFile) return;
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await fetch("/api/clinical/eligibility-import/preview", {
        method: "POST",
        headers: getAuthHeader() as any,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Preview failed");
      setPreview(data);
      setStep("preview");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setStep("importing");
    setLoading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res = await fetch("/api/clinical/eligibility-import/commit", {
        method: "POST",
        headers: getAuthHeader() as any,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      setResult(data);
      setStep("done");
      toast({ title: "Import Complete", description: `${data.created} patients added successfully.` });
    } catch (e: any) {
      setError(e.message);
      setStep("preview");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadTemplate = async () => {
    const res = await fetch("/api/clinical/eligibility-import/template", {
      headers: getAuthHeader() as any,
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "lynkhealth_eligibility_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setStep("upload");
    setSelectedFile(null);
    setPreview(null);
    setResult(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Patient Eligibility Import</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Bulk-import eligible patients from a CSV file. Up to 5,000 rows per file.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleDownloadTemplate}>
          <Download className="w-4 h-4 mr-2" />
          Download Template
        </Button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
          <button className="ml-auto" onClick={() => setError("")}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* ── Step 1: Upload ──────────────────────────────────────────────── */}
      {step === "upload" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Upload className="w-5 h-5" />
              Step 1: Select CSV File
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              className="border-2 border-dashed border-slate-200 rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileText className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              {selectedFile ? (
                <div>
                  <p className="font-medium">{selectedFile.name}</p>
                  <p className="text-sm text-muted-foreground">{(selectedFile.size / 1024).toFixed(1)} KB</p>
                </div>
              ) : (
                <div>
                  <p className="font-medium">Click to select a CSV file</p>
                  <p className="text-sm text-muted-foreground">or drag and drop here</p>
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                className="hidden"
                onChange={handleFileSelect}
              />
            </div>

            <div className="bg-slate-50 rounded-lg p-4 text-sm space-y-2">
              <p className="font-medium">Required columns:</p>
              <p className="text-muted-foreground font-mono text-xs">
                firstName, lastName, dateOfBirth, mrn, gender, phone, email, address, city, state, zipCode, primaryProviderName, insurancePlan, memberId, groupNumber, programType
              </p>
              <p className="text-muted-foreground">Only <strong>firstName</strong> and <strong>lastName</strong> are required. All other columns are optional.</p>
            </div>

            <Button className="w-full" onClick={handlePreview} disabled={!selectedFile || loading}>
              {loading ? "Analyzing..." : "Preview Import"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ── Step 2: Preview ─────────────────────────────────────────────── */}
      {step === "preview" && preview && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600" />
              Step 2: Review Import Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="bg-slate-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold">{preview.totalRows}</p>
                <p className="text-xs text-muted-foreground">Total Rows</p>
              </div>
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-green-700">{preview.eligibleCount}</p>
                <p className="text-xs text-muted-foreground">Will Be Created</p>
              </div>
              <div className="bg-yellow-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-yellow-700">{preview.duplicateCount}</p>
                <p className="text-xs text-muted-foreground">Duplicates (Skipped)</p>
              </div>
              <div className="bg-red-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-red-700">{preview.errorCount}</p>
                <p className="text-xs text-muted-foreground">Errors (Skipped)</p>
              </div>
            </div>

            {preview.errorDetails.length > 0 && (
              <div className="bg-red-50 border border-red-100 rounded-lg p-3 space-y-1">
                <p className="text-sm font-medium text-red-700">Row Errors (first {preview.errorDetails.length} shown):</p>
                {preview.errorDetails.map((e, i) => (
                  <p key={i} className="text-xs text-red-600 font-mono">{e}</p>
                ))}
              </div>
            )}

            {preview.eligibleCount === 0 && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-800">
                No new patients to import. All rows are either duplicates or contain errors.
              </div>
            )}

            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={handleReset}>
                <X className="w-4 h-4 mr-2" />
                Cancel
              </Button>
              <Button
                className="flex-1"
                onClick={handleCommit}
                disabled={preview.eligibleCount === 0 || loading}
              >
                <Users className="w-4 h-4 mr-2" />
                Import {preview.eligibleCount} Patients
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Step: Importing ─────────────────────────────────────────────── */}
      {step === "importing" && (
        <Card>
          <CardContent className="py-12 text-center space-y-4">
            <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="font-medium">Importing patients...</p>
            <p className="text-sm text-muted-foreground">Please do not close this page.</p>
          </CardContent>
        </Card>
      )}

      {/* ── Step: Done ──────────────────────────────────────────────────── */}
      {step === "done" && result && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-green-600" />
              Import Complete
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-green-700">{result.created}</p>
                <p className="text-xs text-muted-foreground">Patients Created</p>
              </div>
              <div className="bg-yellow-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-yellow-700">{result.duplicates}</p>
                <p className="text-xs text-muted-foreground">Duplicates Skipped</p>
              </div>
              <div className="bg-red-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-red-700">{result.errors}</p>
                <p className="text-xs text-muted-foreground">Errors</p>
              </div>
              <div className="bg-slate-50 rounded-lg p-3 text-center">
                <p className="text-xs text-muted-foreground mt-2">Import ID</p>
                <p className="text-sm font-mono font-medium">#{result.importId}</p>
              </div>
            </div>

            {result.errorDetails.length > 0 && (
              <div className="bg-red-50 border border-red-100 rounded-lg p-3 space-y-1">
                <p className="text-sm font-medium text-red-700">Rows with errors (not imported):</p>
                {result.errorDetails.map((e, i) => (
                  <p key={i} className="text-xs text-red-600 font-mono">{e}</p>
                ))}
              </div>
            )}

            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={handleReset}>
                Import Another File
              </Button>
              <Button className="flex-1" onClick={() => window.location.href = "/clinical/patients"}>
                View Patient List
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
