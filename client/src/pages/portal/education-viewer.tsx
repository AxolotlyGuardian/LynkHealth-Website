/**
 * Patient Portal — Health Education Content Viewer
 *
 * Displays a single education content item (article, video, etc.)
 * and tracks viewing/completion progress.
 */
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation, useParams } from "wouter";
import {
  ArrowLeft, Clock, Share2, Bookmark, CheckCircle2, 
  ChevronRight, Loader2, ExternalLink, PlayCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPortalSession } from "./login";

function portalFetch(url: string, options: RequestInit = {}) {
  const session = getPortalSession();
  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.token ?? ""}`,
      ...options.headers,
    },
  });
}

interface EducationContent {
  id: number;
  title: string;
  description: string | null;
  content_type: string;
  category: string;
  body: string | null;
  external_url: string | null;
  thumbnail_url: string | null;
  estimated_minutes: number | null;
  difficulty_level: string;
  conditions: string[] | string;
  tags: string[] | string;
  relatedContent?: any[];
}

export default function PortalEducationViewer() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const session = getPortalSession();
  const [isCompleted, setIsCompleted] = useState(false);

  const { data: content, isLoading } = useQuery<EducationContent>({
    queryKey: ["/api/portal/education/content", id],
    queryFn: () => portalFetch(`/api/portal/education/content/${id}`).then(r => r.json()),
    enabled: !!session && !!id,
  });

  const trackProgress = useMutation({
    mutationFn: async (eventType: string) => {
      return portalFetch("/api/portal/education/progress", {
        method: "POST",
        body: JSON.stringify({
          contentId: parseInt(id!),
          patientId: session?.patient?.id,
          eventType,
        }),
      });
    },
  });

  // Track "viewed" on mount
  useEffect(() => {
    if (session && id) {
      trackProgress.mutate("viewed");
    }
  }, [id]);

  const handleComplete = () => {
    trackProgress.mutate("completed", {
      onSuccess: () => {
        setIsCompleted(true);
        queryClient.invalidateQueries({ queryKey: ["/api/portal/education/assigned"] });
      }
    });
  };

  if (!session) {
    setLocation("/portal");
    return null;
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!content) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <h1 className="text-xl font-bold mb-2">Content not found</h1>
        <Button onClick={() => setLocation("/portal/education")}>Back to Library</Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/education")}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Library
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Bookmark className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8">
              <Share2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 md:p-8 space-y-6">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="uppercase tracking-wider text-[10px]">
              {content.content_type}
            </Badge>
            <span className="text-sm text-muted-foreground">{content.category}</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-slate-900 leading-tight">
            {content.title}
          </h1>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="h-4 w-4" />
              <span>{content.estimated_minutes || 5} min read</span>
            </div>
            <span className="capitalize">{content.difficulty_level} level</span>
          </div>
        </div>

        {/* Media Section */}
        {content.content_type === "video" && content.external_url ? (
          <div className="aspect-video w-full bg-slate-900 rounded-xl overflow-hidden shadow-lg">
            {/* Simple iframe for video, would be more robust in production */}
            <iframe 
              src={content.external_url.replace("watch?v=", "embed/")}
              className="w-full h-full"
              allowFullScreen
              title={content.title}
            />
          </div>
        ) : content.thumbnail_url ? (
          <div className="aspect-video w-full rounded-xl overflow-hidden shadow-md">
            <img src={content.thumbnail_url} alt="" className="w-full h-full object-cover" />
          </div>
        ) : null}

        {/* Content Body */}
        <div className="prose prose-slate max-w-none py-4">
          {content.body ? (
            <div dangerouslySetInnerHTML={{ __html: content.body }} />
          ) : (
            <p className="text-lg text-slate-600 italic">
              {content.description || "No content body available."}
            </p>
          )}
        </div>

        {content.external_url && content.content_type !== "video" && (
          <Card className="bg-blue-50 border-blue-100">
            <CardContent className="p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 bg-blue-100 rounded-full flex items-center justify-center">
                  <ExternalLink className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="font-medium text-blue-900">External Resource</p>
                  <p className="text-sm text-blue-700">View the full content on the original site.</p>
                </div>
              </div>
              <Button asChild>
                <a href={content.external_url} target="_blank" rel="noopener noreferrer">
                  Open Link
                </a>
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Completion Section */}
        <div className="pt-8 border-t flex flex-col items-center text-center space-y-4">
          {isCompleted ? (
            <div className="flex flex-col items-center gap-2 text-green-600">
              <CheckCircle2 className="h-12 w-12" />
              <h2 className="text-xl font-bold">Great job!</h2>
              <p className="text-slate-600">You've completed this resource.</p>
              <Button variant="outline" className="mt-2" onClick={() => setLocation("/portal/education")}>
                Back to Library
              </Button>
            </div>
          ) : (
            <>
              <h2 className="text-xl font-bold">Finished reading?</h2>
              <p className="text-slate-600 max-w-md">
                Mark this as completed to track your progress and earn points toward your health goals.
              </p>
              <Button size="lg" className="px-8" onClick={handleComplete} disabled={trackProgress.isPending}>
                {trackProgress.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                Mark as Completed
              </Button>
            </>
          )}
        </div>

        {/* Related Content */}
        {content.relatedContent && content.relatedContent.length > 0 && (
          <div className="pt-12">
            <h2 className="text-lg font-bold mb-4">Related Resources</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {content.relatedContent.map((item: any) => (
                <Card 
                  key={item.id} 
                  className="cursor-pointer hover:bg-slate-50 transition-colors"
                  onClick={() => setLocation(`/portal/education/${item.id}`)}
                >
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="h-12 w-12 bg-slate-100 rounded flex-shrink-0 overflow-hidden">
                      {item.thumbnail_url ? (
                        <img src={item.thumbnail_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <FileText className="h-5 w-5 text-slate-300" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-sm truncate">{item.title}</h3>
                      <p className="text-xs text-muted-foreground">{item.category} &bull; {item.estimated_minutes || 5} min</p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300" />
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
