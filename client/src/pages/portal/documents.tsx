/**
 * Patient Portal — Documents Page
 *
 * Displays documents shared with the patient including
 * care plan summaries, after-visit summaries, and other shared files.
 */
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  FileText, ArrowLeft, Download, Loader2, File, FileImage,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPortalSession } from "./login";

function portalFetch(url: string) {
  const session = getPortalSession();
  return fetch(url, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.token ?? ""}`,
    },
  });
}

interface Document {
  id: number;
  document_type: string;
  file_name: string;
  description: string | null;
  uploaded_at: string;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  care_plan_summary: "Care Plan Summary",
  after_visit_summary: "After Visit Summary",
  lab_result: "Lab Result",
  imaging: "Imaging Report",
  referral: "Referral",
  consent: "Consent Form",
  other: "Document",
};

export default function PortalDocuments() {
  const [, setLocation] = useLocation();
  const session = getPortalSession();

  const { data: documents = [], isLoading } = useQuery<Document[]>({
    queryKey: ["/api/portal/documents"],
    queryFn: () => portalFetch("/api/portal/documents").then(r => r.json()),
    enabled: !!session,
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  const getFileIcon = (fileName: string) => {
    const ext = fileName.split(".").pop()?.toLowerCase();
    if (["jpg", "jpeg", "png", "gif"].includes(ext || "")) return FileImage;
    return FileText;
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")}>
            <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Documents</h1>
            <p className="text-sm text-slate-500">Documents shared by your care team</p>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4" id="main-content">
        {isLoading ? (
          <div className="text-center py-12">
            <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
            <p className="text-sm text-muted-foreground mt-2">Loading documents...</p>
          </div>
        ) : documents.length > 0 ? (
          <div className="space-y-3">
            {documents.map((doc) => {
              const Icon = getFileIcon(doc.file_name);
              return (
                <Card key={doc.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center flex-shrink-0">
                        <Icon className="h-5 w-5 text-blue-600" aria-hidden="true" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-medium text-sm truncate">{doc.file_name}</h3>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant="outline" className="text-xs">
                            {DOC_TYPE_LABELS[doc.document_type] || doc.document_type}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {new Date(doc.uploaded_at).toLocaleDateString()}
                          </span>
                        </div>
                        {doc.description && (
                          <p className="text-xs text-muted-foreground mt-1 truncate">{doc.description}</p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <File className="h-10 w-10 mx-auto mb-3 opacity-50" aria-hidden="true" />
              <p className="text-lg font-medium">No documents available</p>
              <p className="text-sm mt-1">Documents shared by your care team will appear here.</p>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
