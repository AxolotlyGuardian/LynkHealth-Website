/**
 * Patient Portal — Care Team Page
 *
 * Displays the patient's assigned care team members with
 * contact information and roles.
 */
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  Users, ArrowLeft, Phone, Mail, Star, Loader2, UserCircle,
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

interface CareTeamMember {
  id: number;
  role: string;
  member_name: string;
  specialty: string | null;
  phone: string | null;
  email: string | null;
  is_primary: boolean;
}

const ROLE_COLORS: Record<string, string> = {
  physician: "bg-blue-100 text-blue-700",
  care_manager: "bg-green-100 text-green-700",
  nurse: "bg-purple-100 text-purple-700",
  specialist: "bg-orange-100 text-orange-700",
  therapist: "bg-teal-100 text-teal-700",
  social_worker: "bg-pink-100 text-pink-700",
};

export default function PortalCareTeam() {
  const [, setLocation] = useLocation();
  const session = getPortalSession();

  const { data: members = [], isLoading } = useQuery<CareTeamMember[]>({
    queryKey: ["/api/portal/care-team"],
    queryFn: () => portalFetch("/api/portal/care-team").then(r => r.json()),
    enabled: !!session,
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")}>
            <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" /> Back
          </Button>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Your Care Team</h1>
            <p className="text-sm text-slate-500">The healthcare professionals managing your care</p>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4" id="main-content">
        {isLoading ? (
          <div className="text-center py-12">
            <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
            <p className="text-sm text-muted-foreground mt-2">Loading care team...</p>
          </div>
        ) : members.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            {members.map((member) => (
              <Card key={member.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-5">
                  <div className="flex items-start gap-4">
                    <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0">
                      <UserCircle className="h-8 w-8 text-slate-400" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-base">{member.member_name}</h3>
                        {member.is_primary && (
                          <Badge className="bg-amber-100 text-amber-700 text-xs">
                            <Star className="h-3 w-3 mr-0.5" aria-hidden="true" /> Primary
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge variant="outline" className={ROLE_COLORS[member.role] || "bg-gray-100 text-gray-700"}>
                          {member.role.replace(/_/g, " ")}
                        </Badge>
                        {member.specialty && (
                          <span className="text-sm text-muted-foreground">{member.specialty}</span>
                        )}
                      </div>

                      <div className="mt-3 space-y-1.5">
                        {member.phone && (
                          <a
                            href={`tel:${member.phone}`}
                            className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                          >
                            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                            {member.phone}
                          </a>
                        )}
                        {member.email && (
                          <a
                            href={`mailto:${member.email}`}
                            className="flex items-center gap-2 text-sm text-blue-600 hover:underline"
                          >
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            {member.email}
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <Users className="h-10 w-10 mx-auto mb-3 opacity-50" aria-hidden="true" />
              <p className="text-lg font-medium">No care team members assigned yet</p>
              <p className="text-sm mt-1">Your care team will appear here once assigned by your provider.</p>
            </CardContent>
          </Card>
        )}

        <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
          <p className="text-sm text-blue-800">
            <strong>Need to reach your care team?</strong> You can send a message from the{" "}
            <button
              className="underline font-medium hover:text-blue-900"
              onClick={() => setLocation("/portal/dashboard")}
            >
              dashboard
            </button>{" "}
            or call during business hours. For emergencies, always call 911.
          </p>
        </div>
      </main>
    </div>
  );
}
