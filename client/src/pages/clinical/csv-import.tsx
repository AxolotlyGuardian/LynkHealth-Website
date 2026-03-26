import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { adminFetch } from "@/lib/admin-auth";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  Upload, FileSpreadsheet, CheckCircle2, AlertCircle, Eye, Play, History, X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { format } from "date-fns";

const IMPORT_TYPES = [
  { value: "vitals", label: "Patient Vitals" },
];

const FIELD_OPTIONS: Record<string, Array<{ field: string; label: string; required: boolean; note?: string }>> = {
  vitals: [
    { field: "patientId", label: "Patient ID", required: false, note: "Either Patient ID or MRN required" },
    { field: "mrn", label: "MRN (Medical Record Number)", required: false, note: "Either Patient ID or MRN required" },
    { field: "vitalType", label: "Vital Type", required: true },
    { field: "value", label: "Value", required: true },
    { field: "date", label: "Date", required: false },
  ],
};

type ImportPhase = "upload" | "map" | "preview" | "result";

interface PreviewData {
  headers: string[];
  preview: any[];
  totalRows: number;
  filename: string;
}

interface ImportResult {
  imported: number;
  skipped: number;
  errored: number;
  errorDetails: Array<{ row: number; reason: string }>;
}

export default function CsvImport() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<ImportPhase>("upload");
  const [importType, setImportType] = useState("vitals");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [activeTab, setActiveTab] = useState<"import" | "history">("import");

  const { data: logs = [], isLoading: logsLoading } = useQuery<any[]>({
    queryKey: ["/api/clinical/import/logs"],
    queryFn: async () => {
      const res = await adminFetch("/api/clinical/import/logs");
      return res.json();
    },
  });

  const previewMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      const res = await adminFetch("/api/clinical/import/preview", { method: "POST", body: fd });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error); }
      return res.json() as Promise<PreviewData>;
    },
    onSuccess: (data) => {
      setPreviewData(data);
      setPhase("map");
    },
    onError: (err: Error) => toast({ title: "Parse error", description: err.message, variant: "destructive" }),
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!selectedFile) throw new Error("No file selected");
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("columnMap", JSON.stringify(columnMap));
      fd.append("importType", importType);
      const res = await adminFetch("/api/clinical/import/commit", { method: "POST", body: fd });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error); }
      return res.json() as Promise<ImportResult>;
    },
    onSuccess: (data) => {
      setImportResult(data);
      setPhase("result");
      queryClient.invalidateQueries({ queryKey: ["/api/clinical/import/logs"] });
      toast({ title: "Import complete", description: `${data.imported} rows imported, ${data.errored} errors` });
    },
    onError: (err: Error) => toast({ title: "Import failed", description: err.message, variant: "destructive" }),
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    previewMutation.mutate(file);
  };

  const handleReset = () => {
    setPhase("upload");
    setSelectedFile(null);
    setPreviewData(null);
    setColumnMap({});
    setImportResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const fields = FIELD_OPTIONS[importType] || [];
  // All strictly required fields mapped, and at least one patient identifier (patientId or mrn) mapped
  const strictRequiredsMapped = fields.filter(f => f.required).every(f => columnMap[f.field]);
  const patientIdentifierMapped = !!(columnMap["patientId"] || columnMap["mrn"]);
  const requiredsMapped = strictRequiredsMapped && patientIdentifierMapped;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <FileSpreadsheet className="h-6 w-6 text-blue-600" />
          CSV / XLSX Import
        </h1>
        <p className="text-sm text-slate-500 mt-1">Upload spreadsheet data to import patient records in bulk</p>
      </div>

      <div className="flex gap-2">
        {(["import", "history"] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors capitalize ${activeTab === tab ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}
          >
            {tab === "history" ? "Import History" : "New Import"}
          </button>
        ))}
      </div>

      {activeTab === "import" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Upload className="h-5 w-5 text-blue-600" />
              {phase === "upload" ? "Upload File" : phase === "map" ? "Map Columns" : phase === "preview" ? "Preview" : "Import Results"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Phase: Upload */}
            {phase === "upload" && (
              <div className="space-y-4">
                <div>
                  <Label className="text-sm font-medium">Import Type</Label>
                  <Select value={importType} onValueChange={setImportType}>
                    <SelectTrigger className="mt-1.5 w-64">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IMPORT_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div
                  className="border-2 border-dashed border-slate-300 rounded-xl p-10 text-center hover:border-blue-400 hover:bg-blue-50/30 transition-colors cursor-pointer"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileSpreadsheet className="h-10 w-10 text-slate-400 mx-auto mb-3" />
                  <p className="font-medium text-slate-700">Click to upload a CSV or XLSX file</p>
                  <p className="text-sm text-slate-400 mt-1">Maximum file size: 10 MB</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {previewMutation.isPending && <p className="text-blue-600 text-sm mt-2">Parsing file...</p>}
                </div>
              </div>
            )}

            {/* Phase: Map columns */}
            {phase === "map" && previewData && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-slate-800">{previewData.filename}</p>
                    <p className="text-sm text-slate-500">{previewData.totalRows.toLocaleString()} data rows detected</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleReset}><X className="h-3.5 w-3.5 mr-1.5" /> Change file</Button>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-700 mb-3">Map columns to fields</h3>
                  {!patientIdentifierMapped && (
                    <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 mb-3">
                      Map either <strong>Patient ID</strong> or <strong>MRN</strong> as the patient identifier.
                    </p>
                  )}
                  <div className="space-y-3">
                    {fields.map(f => (
                      <div key={f.field} className="flex items-center gap-3">
                        <div className="w-48 shrink-0">
                          <span className="text-sm font-medium text-slate-700">{f.label}</span>
                          {f.required && <span className="text-red-500 ml-0.5">*</span>}
                          {f.note && <span className="block text-xs text-slate-400">{f.note}</span>}
                        </div>
                        <Select value={columnMap[f.field] || ""} onValueChange={v => setColumnMap(m => ({ ...m, [f.field]: v }))}>
                          <SelectTrigger className="flex-1">
                            <SelectValue placeholder="Select column..." />
                          </SelectTrigger>
                          <SelectContent>
                            {previewData.headers.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-700 mb-3">Preview (first 10 rows)</h3>
                  <div className="rounded-lg border overflow-auto max-h-64">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b sticky top-0">
                        <tr>
                          {previewData.headers.map(h => <th key={h} className="text-left px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">{h}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {previewData.preview.map((row, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            {previewData.headers.map(h => <td key={h} className="px-3 py-2 text-slate-600 whitespace-nowrap">{String(row[h] ?? "")}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={handleReset}>Cancel</Button>
                  <Button
                    disabled={!requiredsMapped || commitMutation.isPending}
                    onClick={() => commitMutation.mutate()}
                    className="gap-2"
                  >
                    <Play className="h-4 w-4" />
                    {commitMutation.isPending ? "Importing..." : `Import ${previewData.totalRows.toLocaleString()} rows`}
                  </Button>
                </div>
              </div>
            )}

            {/* Phase: Results */}
            {phase === "result" && importResult && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <Card className="border-green-200">
                    <CardContent className="pt-4 text-center">
                      <CheckCircle2 className="h-6 w-6 text-green-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-green-600">{importResult.imported}</p>
                      <p className="text-xs text-slate-500">Rows Imported</p>
                    </CardContent>
                  </Card>
                  <Card className="border-amber-200">
                    <CardContent className="pt-4 text-center">
                      <AlertCircle className="h-6 w-6 text-amber-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-amber-600">{importResult.skipped}</p>
                      <p className="text-xs text-slate-500">Rows Skipped</p>
                    </CardContent>
                  </Card>
                  <Card className="border-red-200">
                    <CardContent className="pt-4 text-center">
                      <X className="h-6 w-6 text-red-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-red-600">{importResult.errored}</p>
                      <p className="text-xs text-slate-500">Rows Errored</p>
                    </CardContent>
                  </Card>
                </div>

                {importResult.errorDetails && importResult.errorDetails.length > 0 && (
                  <div>
                    <h3 className="text-sm font-semibold text-red-700 mb-2">Error Details</h3>
                    <div className="rounded-lg border border-red-200 divide-y max-h-48 overflow-y-auto">
                      {importResult.errorDetails.map((e, i) => (
                        <div key={i} className="px-3 py-2 text-xs flex gap-3">
                          <span className="font-medium text-red-700 shrink-0">Row {e.row}</span>
                          <span className="text-slate-600">{e.reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <Button onClick={handleReset}>Start New Import</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === "history" && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <History className="h-5 w-5 text-blue-600" />
              Import History
            </CardTitle>
          </CardHeader>
          <CardContent>
            {logsLoading ? (
              <div className="space-y-2">{[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}</div>
            ) : logs.length === 0 ? (
              <div className="text-center py-8 text-slate-400">
                <History className="h-8 w-8 mx-auto mb-2" />
                <p className="text-sm">No imports yet</p>
              </div>
            ) : (
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Filename</th>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Type</th>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Imported By</th>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Imported</th>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Skipped</th>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Errors</th>
                      <th className="text-left px-4 py-2.5 font-semibold text-slate-700">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {logs.map((log: any) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-medium text-slate-800 max-w-xs truncate">{log.sourceFilename}</td>
                        <td className="px-4 py-2.5 capitalize text-slate-500">{log.importType}</td>
                        <td className="px-4 py-2.5 text-slate-500">{log.importedByName || "—"}</td>
                        <td className="px-4 py-2.5"><Badge className="bg-green-100 text-green-700">{log.rowsImported}</Badge></td>
                        <td className="px-4 py-2.5"><Badge className="bg-amber-100 text-amber-700">{log.rowsSkipped}</Badge></td>
                        <td className="px-4 py-2.5"><Badge className={log.rowsErrored > 0 ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}>{log.rowsErrored}</Badge></td>
                        <td className="px-4 py-2.5 text-slate-500 text-xs">{log.createdAt ? format(new Date(log.createdAt), "MMM d, yyyy h:mm a") : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
