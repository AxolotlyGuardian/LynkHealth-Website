/**
 * MFA Setup Wizard
 * Guides users through enabling TOTP-based MFA on their account.
 * Step 1: Show QR code to scan with authenticator app
 * Step 2: Verify first TOTP code to confirm setup
 * Step 3: Show backup codes (displayed once)
 */
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Shield, CheckCircle, Copy, AlertTriangle } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { useToast } from "@/hooks/use-toast";

type Step = "intro" | "qr" | "verify" | "backup" | "done";

export default function MfaSetupPage() {
  const [step, setStep] = useState<Step>("intro");
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>("");
  const [totpCode, setTotpCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();

  const getAuthHeader = () => {
    const token = getAdminToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const handleStartSetup = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/mfa/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Setup failed");
      setQrCodeDataUrl(data.qrCodeDataUrl);
      setStep("qr");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!totpCode || totpCode.length < 6) {
      setError("Please enter the 6-digit code from your authenticator app.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/mfa/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() },
        body: JSON.stringify({ totpCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed");
      setBackupCodes(data.backupCodes);
      setStep("backup");
    } catch (e: any) {
      setError(e.message);
      setTotpCode("");
    } finally {
      setLoading(false);
    }
  };

  const copyBackupCodes = () => {
    navigator.clipboard.writeText(backupCodes.join("\n"));
    toast({ title: "Copied", description: "Backup codes copied to clipboard." });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Shield className="w-6 h-6 text-blue-600" />
          </div>
          <CardTitle className="text-xl">Set Up Two-Factor Authentication</CardTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Protect your account with an authenticator app (Google Authenticator, Authy, etc.)
          </p>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {/* ── Step: Intro ─────────────────────────────────────── */}
          {step === "intro" && (
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 text-sm text-blue-800 space-y-2">
                <p className="font-medium">What you will need:</p>
                <ul className="list-disc list-inside space-y-1 ml-2">
                  <li>An authenticator app installed on your phone</li>
                  <li>About 2 minutes to complete setup</li>
                </ul>
                <p className="mt-2">
                  Recommended apps: <strong>Google Authenticator</strong>, <strong>Authy</strong>, or <strong>Microsoft Authenticator</strong>.
                </p>
              </div>
              <Button className="w-full" onClick={handleStartSetup} disabled={loading}>
                {loading ? "Generating..." : "Begin Setup"}
              </Button>
            </div>
          )}

          {/* ── Step: QR Code ────────────────────────────────────── */}
          {step === "qr" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground text-center">
                Open your authenticator app and scan this QR code:
              </p>
              {qrCodeDataUrl && (
                <div className="flex justify-center">
                  <img src={qrCodeDataUrl} alt="TOTP QR Code" className="w-48 h-48 border rounded-lg" />
                </div>
              )}
              <p className="text-sm text-muted-foreground text-center">
                After scanning, click <strong>Next</strong> to verify the code.
              </p>
              <Button className="w-full" onClick={() => setStep("verify")}>
                Next — Enter Verification Code
              </Button>
            </div>
          )}

          {/* ── Step: Verify ─────────────────────────────────────── */}
          {step === "verify" && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground text-center">
                Enter the 6-digit code shown in your authenticator app to confirm setup:
              </p>
              <div className="space-y-2">
                <Label htmlFor="totpCode">Verification Code</Label>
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
                />
              </div>
              <Button className="w-full" onClick={handleConfirm} disabled={loading || totpCode.length < 6}>
                {loading ? "Verifying..." : "Confirm & Enable MFA"}
              </Button>
              <Button variant="outline" className="w-full" onClick={() => setStep("qr")}>
                Back
              </Button>
            </div>
          )}

          {/* ── Step: Backup Codes ───────────────────────────────── */}
          {step === "backup" && (
            <div className="space-y-4">
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-800">
                <p className="font-medium flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Save these backup codes now — they will not be shown again.
                </p>
                <p className="mt-1">
                  Each code can be used once if you lose access to your authenticator app.
                </p>
              </div>
              <div className="bg-slate-900 rounded-lg p-4 font-mono text-sm text-green-400 grid grid-cols-2 gap-2">
                {backupCodes.map((code, i) => (
                  <span key={i}>{code}</span>
                ))}
              </div>
              <Button variant="outline" className="w-full" onClick={copyBackupCodes}>
                <Copy className="w-4 h-4 mr-2" />
                Copy All Backup Codes
              </Button>
              <Button className="w-full" onClick={() => setStep("done")}>
                I Have Saved My Backup Codes
              </Button>
            </div>
          )}

          {/* ── Step: Done ───────────────────────────────────────── */}
          {step === "done" && (
            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-8 h-8 text-green-600" />
              </div>
              <p className="font-medium text-lg">MFA is now enabled on your account.</p>
              <p className="text-sm text-muted-foreground">
                You will be asked for a verification code each time you log in.
              </p>
              <Button className="w-full" onClick={() => window.location.href = "/admin"}>
                Return to Dashboard
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
