/**
 * Patient Portal — Health Education Library
 *
 * Displays a searchable, filterable library of health education content.
 * Includes personalized recommendations based on patient conditions.
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  BookOpen, Video, FileText, Search, Filter, ArrowLeft,
  Clock, Star, ChevronRight, Loader2, Info, CheckCircle2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  content_type: "article" | "video" | "infographic" | "checklist" | "faq";
  category: string;
  thumbnail_url: string | null;
  estimated_minutes: number | null;
  difficulty_level: string;
  conditions: string[] | string;
  tags: string[] | string;
  relevanceScore?: number;
}

const TYPE_ICONS = {
  article: FileText,
  video: Video,
  infographic: BookOpen,
  checklist: CheckCircle2,
  faq: Info,
};

export default function PortalEducation() {
  const [, setLocation] = useLocation();
  const session = getPortalSession();
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");

  // Fetch recommendations
  const { data: recData } = useQuery<{ recommendations: EducationContent[] }>({
    queryKey: ["/api/portal/education/recommendations", session?.patient?.id],
    queryFn: () => portalFetch(`/api/portal/education/recommendations/${session?.patient?.id}`).then(r => r.json()),
    enabled: !!session,
  });

  // Fetch library content
  const { data: libraryData, isLoading } = useQuery<{ content: EducationContent[], categories: any[] }>({
    queryKey: ["/api/portal/education/library", selectedCategory, search],
    queryFn: () => {
      const params = new URLSearchParams();
      if (selectedCategory !== "all") params.append("category", selectedCategory);
      if (search) params.append("search", search);
      return portalFetch(`/api/portal/education/library?${params.toString()}`).then(r => r.json());
    },
    enabled: !!session,
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  const ContentCard = ({ item }: { item: EducationContent }) => {
    const Icon = TYPE_ICONS[item.content_type] || FileText;
    return (
      <Card 
        className="cursor-pointer hover:shadow-md transition-shadow overflow-hidden flex flex-col"
        onClick={() => setLocation(`/portal/education/${item.id}`)}
      >
        {item.thumbnail_url ? (
          <div className="aspect-video w-full overflow-hidden bg-slate-100">
            <img src={item.thumbnail_url} alt="" className="w-full h-full object-cover" />
          </div>
        ) : (
          <div className="aspect-video w-full bg-blue-50 flex items-center justify-center">
            <Icon className="h-10 w-10 text-blue-200" aria-hidden="true" />
          </div>
        )}
        <CardContent className="p-4 flex-1 flex flex-col">
          <div className="flex items-center gap-2 mb-2">
            <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
              {item.content_type}
            </Badge>
            <span className="text-xs text-muted-foreground">{item.category}</span>
          </div>
          <h3 className="font-semibold text-sm line-clamp-2 mb-2">{item.title}</h3>
          <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>{item.estimated_minutes || 5} min</span>
            </div>
            <span className="capitalize">{item.difficulty_level}</span>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b px-4 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")}>
              <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" /> Back
            </Button>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Health Education</h1>
              <p className="text-sm text-slate-500">Resources to help you manage your health</p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 space-y-8" id="main-content">
        {/* Recommendations Section */}
        {recData?.recommendations && recData.recommendations.length > 0 && !search && selectedCategory === "all" && (
          <section aria-label="Recommended for you">
            <div className="flex items-center gap-2 mb-4">
              <Star className="h-5 w-5 text-amber-500 fill-amber-500" aria-hidden="true" />
              <h2 className="text-lg font-bold">Recommended for You</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              {recData.recommendations.slice(0, 4).map(item => (
                <ContentCard key={item.id} item={item} />
              ))}
            </div>
          </section>
        )}

        {/* Library Section */}
        <section aria-label="Education library">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
            <h2 className="text-lg font-bold">Library</h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input 
                  placeholder="Search resources..." 
                  className="pl-9 w-full sm:w-64"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0 no-scrollbar">
                <Button 
                  variant={selectedCategory === "all" ? "default" : "outline"} 
                  size="sm"
                  onClick={() => setSelectedCategory("all")}
                >
                  All
                </Button>
                {libraryData?.categories?.map(cat => (
                  <Button 
                    key={cat.category}
                    variant={selectedCategory === cat.category ? "default" : "outline"} 
                    size="sm"
                    onClick={() => setSelectedCategory(cat.category)}
                    className="whitespace-nowrap"
                  >
                    {cat.category}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="text-center py-12">
              <Loader2 className="h-8 w-8 animate-spin mx-auto text-blue-600" aria-hidden="true" />
              <p className="text-muted-foreground mt-2">Loading resources...</p>
            </div>
          ) : libraryData?.content && libraryData.content.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {libraryData.content.map(item => (
                <ContentCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <Card className="py-12 text-center">
              <CardContent>
                <BookOpen className="h-12 w-12 mx-auto mb-4 text-slate-200" aria-hidden="true" />
                <h3 className="text-lg font-medium">No resources found</h3>
                <p className="text-muted-foreground">Try adjusting your search or filters.</p>
                <Button 
                  variant="link" 
                  onClick={() => { setSearch(""); setSelectedCategory("all"); }}
                  className="mt-2"
                >
                  Clear all filters
                </Button>
              </CardContent>
            </Card>
          )}
        </section>
      </main>
    </div>
  );
}
