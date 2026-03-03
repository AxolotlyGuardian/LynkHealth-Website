/**
 * MFA Verification Page
 * Second step of the login flow when MFA is enabled.
 * Receives challengeToken and user info from the login page via location state.
 */
import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Shield, AlertTriangle } from "lucide-react";

export default function MfaVerifyPage() {
  const [, setLocation] = useLocation();
  const [totpCode, setTotpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);

  // challengeToken and user are passed via sessionStorage from the login page
  const challengeToken = sessionStorage.getItem("mfa_challenge_token");
  const pendingUser = (() => {
    try { return JSON.parse(sessionStorage.getItem("mfa_pending_user") || "null"); }
    catch { return null; }
  })();

  useEffect(() => {
    if (!challengeToken || !pendingUser) {
      // No pending MFA challenge — redirect to login
      setLocation("/admin/login");
    }
  }, [challengeToken, pendingUser]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpCode) return;
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/admin/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeToken, totpCode }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Invalid code. Please try again.");
        setTotpCode("");
        return;
      }

      // Success — store session and redirect
      sessionStorage.removeItem("mfa_challenge_token");
      sessionStorage.removeItem("mfa_pending_user");
      localStorage.setItem("lynk_admin_token", data.token);
      localStorage.setItem("lynk_admin_user", JSON.stringify(data.user));

      const role = data.user?.role;
      if (role === "practice_admin" || role === "care_coordinator" || role === "enrollment_specialist") {
        setLocation("/clinical/dashboard");
      } else {
        setLocation("/admin");
      }
    } catch {
      setError("Connection error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Shield className="w-6 h-6 text-blue-600" />
          </div>
          <CardTitle className="text-xl">Two-Factor Authentication</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            {pendingUser?.email && (
              <span>Signing in as <strong>{pendingUser.email}</strong></span>
            )}
          </p>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleVerify} className="space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            {!useBackupCode ? (
              <div className="space-y-2">
                <Label htmlFor="totpCode">Authenticator Code</Label>
                <Input
                  id="totpCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="000000"
                  className="text-center text-2xl tracking-widest"
                  autoFocus
                  autoComplete="one-time-code"
                />
                <p className="text-xs text-muted-foreground text-center">
                  Enter the 6-digit code from your authenticator app.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="backupCode">Backup Code</Label>
                <Input
                  id="backupCode"
                  type="text"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.toUpperCase().replace(/[^A-F0-9]/g, ""))}
                  placeholder="A3F2B1C9"
                  className="text-center text-xl tracking-widest font-mono"
                  autoFocus
                />
                <p className="text-xs text-muted-foreground text-center">
                  Enter one of your 8-character backup codes.
                </p>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading || totpCode.length < 6}>
              {loading ? "Verifying..." : "Verify"}
            </Button>

            <div className="text-center">
              <button
                type="button"
                className="text-sm text-primary hover:underline"
                onClick={() => { setUseBackupCode(!useBackupCode); setTotpCode(""); setError(""); }}
              >
                {useBackupCode ? "Use authenticator app instead" : "Use a backup code instead"}
              </button>
            </div>

            <div className="text-center">
              <button
                type="button"
                className="text-sm text-muted-foreground hover:underline"
                onClick={() => {
                  sessionStorage.removeItem("mfa_challenge_token");
                  sessionStorage.removeItem("mfa_pending_user");
                  setLocation("/admin/login");
                }}
              >
                Cancel and return to login
              </button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
