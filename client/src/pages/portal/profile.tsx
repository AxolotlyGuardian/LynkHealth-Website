/**
 * Patient Portal — Profile Page
 *
 * Displays and allows editing of patient demographics
 * and contact information. Only certain fields are editable
 * by the patient (phone, address, emergency contact).
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  User, ArrowLeft, Loader2, Save, Phone, MapPin, AlertCircle,
  CheckCircle2, Edit2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

interface PatientProfile {
  id: number;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  primary_provider_name: string | null;
  care_manager_name: string | null;
}

export default function PortalProfile() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const session = getPortalSession();
  const [isEditing, setIsEditing] = useState(false);
  const [editData, setEditData] = useState<Partial<PatientProfile>>({});
  const [saveSuccess, setSaveSuccess] = useState(false);

  const { data: profile, isLoading } = useQuery<PatientProfile>({
    queryKey: ["/api/portal/profile"],
    queryFn: () => portalFetch("/api/portal/profile").then(r => r.json()),
    enabled: !!session,
  });

  const saveMutation = useMutation({
    mutationFn: async (data: Record<string, string>) => {
      const res = await portalFetch("/api/portal/profile", {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to save");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/portal/profile"] });
      setIsEditing(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    },
  });

  if (!session) {
    setLocation("/portal");
    return null;
  }

  const startEditing = () => {
    if (profile) {
      setEditData({
        phone: profile.phone || "",
        address: profile.address || "",
        city: profile.city || "",
        state: profile.state || "",
        zip_code: profile.zip_code || "",
        emergency_contact_name: profile.emergency_contact_name || "",
        emergency_contact_phone: profile.emergency_contact_phone || "",
      });
      setIsEditing(true);
    }
  };

  const handleSave = () => {
    saveMutation.mutate({
      phone: editData.phone || "",
      address: editData.address || "",
      city: editData.city || "",
      state: editData.state || "",
      zipCode: editData.zip_code || "",
      emergencyContactName: editData.emergency_contact_name || "",
      emergencyContactPhone: editData.emergency_contact_phone || "",
    });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")}>
              <ArrowLeft className="h-4 w-4 mr-1" aria-hidden="true" /> Back
            </Button>
            <div>
              <h1 className="text-xl font-bold text-slate-900">My Profile</h1>
              <p className="text-sm text-slate-500">View and update your information</p>
            </div>
          </div>
          {!isEditing && profile && (
            <Button variant="outline" size="sm" onClick={startEditing}>
              <Edit2 className="h-4 w-4 mr-1" aria-hidden="true" /> Edit
            </Button>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 space-y-4" id="main-content">
        {saveSuccess && (
          <div role="alert" className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Profile updated successfully.
          </div>
        )}

        {isLoading ? (
          <div className="text-center py-12">
            <Loader2 className="h-6 w-6 animate-spin mx-auto" aria-hidden="true" />
          </div>
        ) : profile ? (
          <>
            {/* Personal Information (read-only) */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <User className="h-4 w-4" aria-hidden="true" /> Personal Information
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Name</span>
                    <p className="font-medium">{profile.first_name} {profile.last_name}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Date of Birth</span>
                    <p className="font-medium">{profile.date_of_birth ? new Date(profile.date_of_birth).toLocaleDateString() : "—"}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Gender</span>
                    <p className="font-medium capitalize">{profile.gender || "—"}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Email</span>
                    <p className="font-medium">{profile.email || "—"}</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-4">
                  To update your name, date of birth, or email, please contact your care team.
                </p>
              </CardContent>
            </Card>

            {/* Contact Information (editable) */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Phone className="h-4 w-4" aria-hidden="true" /> Contact Information
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isEditing ? (
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="edit-phone">Phone Number</Label>
                      <Input id="edit-phone" value={editData.phone || ""} onChange={(e) => setEditData(prev => ({ ...prev, phone: e.target.value }))} />
                    </div>
                    <div>
                      <Label htmlFor="edit-address">Address</Label>
                      <Input id="edit-address" value={editData.address || ""} onChange={(e) => setEditData(prev => ({ ...prev, address: e.target.value }))} />
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <Label htmlFor="edit-city">City</Label>
                        <Input id="edit-city" value={editData.city || ""} onChange={(e) => setEditData(prev => ({ ...prev, city: e.target.value }))} />
                      </div>
                      <div>
                        <Label htmlFor="edit-state">State</Label>
                        <Input id="edit-state" value={editData.state || ""} onChange={(e) => setEditData(prev => ({ ...prev, state: e.target.value }))} />
                      </div>
                      <div>
                        <Label htmlFor="edit-zip">ZIP Code</Label>
                        <Input id="edit-zip" value={editData.zip_code || ""} onChange={(e) => setEditData(prev => ({ ...prev, zip_code: e.target.value }))} />
                      </div>
                    </div>
                    <div className="flex gap-2 pt-2">
                      <Button onClick={handleSave} disabled={saveMutation.isPending}>
                        {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" aria-hidden="true" /> : <Save className="h-4 w-4 mr-1" aria-hidden="true" />}
                        Save Changes
                      </Button>
                      <Button variant="outline" onClick={() => setIsEditing(false)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-muted-foreground">Phone</span>
                      <p className="font-medium">{profile.phone || "—"}</p>
                    </div>
                    <div className="col-span-2">
                      <span className="text-muted-foreground">Address</span>
                      <p className="font-medium">
                        {[profile.address, profile.city, profile.state, profile.zip_code].filter(Boolean).join(", ") || "—"}
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Emergency Contact (editable) */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" aria-hidden="true" /> Emergency Contact
                </CardTitle>
              </CardHeader>
              <CardContent>
                {isEditing ? (
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="edit-ec-name">Contact Name</Label>
                      <Input id="edit-ec-name" value={editData.emergency_contact_name || ""} onChange={(e) => setEditData(prev => ({ ...prev, emergency_contact_name: e.target.value }))} />
                    </div>
                    <div>
                      <Label htmlFor="edit-ec-phone">Contact Phone</Label>
                      <Input id="edit-ec-phone" value={editData.emergency_contact_phone || ""} onChange={(e) => setEditData(prev => ({ ...prev, emergency_contact_phone: e.target.value }))} />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-muted-foreground">Name</span>
                      <p className="font-medium">{profile.emergency_contact_name || "—"}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Phone</span>
                      <p className="font-medium">{profile.emergency_contact_phone || "—"}</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Care Providers (read-only) */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Care Providers</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Primary Provider</span>
                    <p className="font-medium">{profile.primary_provider_name || "—"}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Care Manager</span>
                    <p className="font-medium">{profile.care_manager_name || "—"}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}
      </main>
    </div>
  );
}
