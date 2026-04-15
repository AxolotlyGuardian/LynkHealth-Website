/**
 * Patient Portal Login Page
 *
 * Supports two authentication methods:
 * 1. MRN + Date of Birth (existing flow)
 * 2. Email + Date of Birth with magic link (new passwordless flow)
 *
 * The magic link flow is more secure and HIPAA-friendly as it
 * avoids storing passwords and uses time-limited tokens.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Heart, Loader2, Lock, Mail, ArrowRight, CheckCircle, Shield } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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

  // MRN login state
  const [mrn, setMrn] = useState("");
  const [dob, setDob] = useState("");
  const [error, setError] = useState("");

  // Magic link state
  const [email, setEmail] = useState("");
  const [emailDob, setEmailDob] = useState("");
  const [magicLinkError, setMagicLinkError] = useState("");
  const [magicLinkSent, setMagicLinkSent] = useState(false);

  // MRN login mutation (existing flow)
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

  // Magic link mutation (new flow)
  const magicLinkMut = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/portal/auth/request-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), dateOfBirth: emailDob }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Request failed");
      }
      return res.json();
    },
    onSuccess: () => {
      setMagicLinkSent(true);
    },
    onError: (err: Error) => {
      setMagicLinkError(err.message);
    },
  });

  if (magicLinkSent) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <Card className="w-full max-w-md shadow-lg border-0">
          <CardHeader className="text-center">
            <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
              <CheckCircle className="h-8 w-8 text-green-600" aria-hidden="true" />
            </div>
            <CardTitle className="text-2xl">Check Your Email</CardTitle>
            <CardDescription className="text-base mt-2">
              If an account exists with that email and date of birth, we have sent you a secure
              access link. The link will expire in 15 minutes.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center space-y-4">
            <p className="text-sm text-muted-foreground">
              Did not receive the email? Check your spam folder or try again.
            </p>
            <Button variant="outline" onClick={() => { setMagicLinkSent(false); setEmail(""); setEmailDob(""); }}>
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-blue-600 mb-4">
            <Heart className="w-8 h-8 text-white" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">Patient Portal</h1>
          <p className="text-slate-500 mt-2">Lynk Health — Your care, your way</p>
        </div>

        <Card className="shadow-lg border-0">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Shield className="w-5 h-5 text-blue-600" aria-hidden="true" />
              Secure Sign In
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="mrn" className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4">
                <TabsTrigger value="mrn">MRN Login</TabsTrigger>
                <TabsTrigger value="email">Email Access</TabsTrigger>
              </TabsList>

              {/* MRN Login Tab (existing flow) */}
              <TabsContent value="mrn" className="space-y-4">
                {error && (
                  <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                    {error}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="mrn">
                    Medical Record Number (MRN) <span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <Input
                    id="mrn"
                    value={mrn}
                    onChange={e => { setMrn(e.target.value); setError(""); }}
                    placeholder="Enter your MRN"
                    disabled={loginMut.isPending}
                    aria-describedby="mrn-help"
                  />
                  <p id="mrn-help" className="text-xs text-slate-400">
                    Your MRN can be found on any Lynk Health correspondence.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dob">
                    Date of Birth <span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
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
                  {loginMut.isPending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Lock className="w-4 h-4" aria-hidden="true" />}
                  {loginMut.isPending ? "Signing in..." : "Sign In"}
                </Button>
              </TabsContent>

              {/* Email Magic Link Tab (new flow) */}
              <TabsContent value="email" className="space-y-4">
                {magicLinkError && (
                  <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                    {magicLinkError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="portal-email">
                    Email Address <span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <Input
                      id="portal-email"
                      type="email"
                      placeholder="your.email@example.com"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setMagicLinkError(""); }}
                      disabled={magicLinkMut.isPending}
                      autoComplete="email"
                      className="pl-10"
                      aria-describedby="email-help"
                    />
                  </div>
                  <p id="email-help" className="text-xs text-slate-400">
                    The email address on file with your healthcare provider.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="email-dob">
                    Date of Birth <span className="text-destructive" aria-hidden="true">*</span>
                  </Label>
                  <Input
                    id="email-dob"
                    type="date"
                    value={emailDob}
                    onChange={(e) => { setEmailDob(e.target.value); setMagicLinkError(""); }}
                    disabled={magicLinkMut.isPending}
                  />
                </div>

                <Button
                  className="w-full gap-2 mt-2"
                  onClick={() => magicLinkMut.mutate()}
                  disabled={!email.trim() || !emailDob || magicLinkMut.isPending}
                >
                  {magicLinkMut.isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Sending link...
                    </>
                  ) : (
                    <>
                      Send Access Link
                      <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>

                <p className="text-xs text-center text-slate-400">
                  We will send a secure one-time link to your email. No password needed.
                </p>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        <p className="text-xs text-center text-slate-400 mt-6">
          Protected by 256-bit encryption &middot; HIPAA Compliant
        </p>
      </div>
    </div>
  );
}
