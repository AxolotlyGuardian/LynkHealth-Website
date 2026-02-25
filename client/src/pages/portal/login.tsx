import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Heart, Loader2, Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const PORTAL_KEY = "portal_session";

export function getPortalSession(): { token: string; patient: { firstName: string; lastName: string; id: number } } | null {
  try {
    const stored = sessionStorage.getItem(PORTAL_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export function clearPortalSession() {
  sessionStorage.removeItem(PORTAL_KEY);
}

export default function PortalLogin() {
  const [, setLocation] = useLocation();
  const [mrn, setMrn] = useState("");
  const [dob, setDob] = useState("");
  const [error, setError] = useState("");

  const loginMut = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mrn: mrn.trim(), dateOfBirth: dob }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Login failed");
      }
      return res.json();
    },
    onSuccess: (data) => {
      sessionStorage.setItem(PORTAL_KEY, JSON.stringify({ token: data.token, patient: data.patient }));
      setLocation("/portal/dashboard");
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-600 mb-4">
            <Heart className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Patient Portal</h1>
          <p className="text-slate-500 mt-2">Lynk Health — Your care, your way</p>
        </div>

        <Card className="shadow-lg border-0">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Lock className="w-5 h-5 text-blue-600" />
              Secure Sign In
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="mrn">Medical Record Number (MRN)</Label>
              <Input
                id="mrn"
                value={mrn}
                onChange={e => { setMrn(e.target.value); setError(""); }}
                placeholder="Enter your MRN"
                disabled={loginMut.isPending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dob">Date of Birth</Label>
              <Input
                id="dob"
                type="date"
                value={dob}
                onChange={e => { setDob(e.target.value); setError(""); }}
                disabled={loginMut.isPending}
              />
            </div>

            <Button
              className="w-full gap-2 mt-2"
              onClick={() => loginMut.mutate()}
              disabled={!mrn.trim() || !dob || loginMut.isPending}
            >
              {loginMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              {loginMut.isPending ? "Signing in…" : "Sign In"}
            </Button>

            <p className="text-xs text-slate-400 text-center mt-4">
              Your MRN can be found on any Lynk Health correspondence or by calling your care team.
            </p>
          </CardContent>
        </Card>

        <p className="text-xs text-center text-slate-400 mt-6">
          Protected by 256-bit encryption · HIPAA Compliant
        </p>
      </div>
    </div>
  );
}
