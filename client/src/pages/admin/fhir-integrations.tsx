/**
 * FHIR Integrations Admin Page
 *
 * Provides admin interface for managing:
 * - FHIR API keys (create, revoke, monitor usage)
 * - ADT feed connections and monitoring
 * - Integration health dashboard
 * - Message processing logs
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Key, Plus, Trash2, Activity, AlertTriangle, CheckCircle2,
  XCircle, RefreshCw, Server, Shield, Clock, BarChart3,
  FileText, Copy, Eye, EyeOff, Loader2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

// ══════════════════════════════════════════════════════════════════════════════
// Types
// ══════════════════════════════════════════════════════════════════════════════

interface ApiKey {
  id: number;
  name: string;
  organization_id: number;
  scopes: string[];
  is_active: boolean;
  created_at: string;
  expires_at: string | null;
  last_used_at: string | null;
  key_preview: string;
}

interface AdtMessage {
  id: number;
  event_type: string;
  message_id: string;
  sending_facility: string;
  patient_name: string;
  status: string;
  matched_patient_name: string | null;
  received_at: string;
  error_message: string | null;
}

interface Integration {
  id: number;
  name: string;
  facility_name: string;
  type: string;
  is_active: boolean;
  messages_24h: number;
  last_message_at: string | null;
}

interface AdtStats {
  summary: {
    total_messages: number;
    processed: number;
    unmatched: number;
    errors: number;
    last_24h: number;
    last_7d: number;
    unique_facilities: number;
    unique_patients: number;
  };
  eventBreakdown: Array<{ event_type: string; count: number }>;
}

// ══════════════════════════════════════════════════════════════════════════════
// Component
// ══════════════════════════════════════════════════════════════════════════════

export default function FhirIntegrationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [newKeyDialog, setNewKeyDialog] = useState(false);
  const [newKeyResult, setNewKeyResult] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [newIntDialog, setNewIntDialog] = useState(false);

  // Form state
  const [keyName, setKeyName] = useState("");
  const [keyScopes, setKeyScopes] = useState<string>("read");
  const [keyExpiry, setKeyExpiry] = useState<string>("");
  const [intName, setIntName] = useState("");
  const [intFacility, setIntFacility] = useState("");
  const [intType, setIntType] = useState<string>("adt_feed");

  // ════════════════════════════════════════════════════════════════════════
  // Queries
  // ════════════════════════════════════════════════════════════════════════

  const { data: apiKeys = [], isLoading: keysLoading } = useQuery<ApiKey[]>({
    queryKey: ["/api/admin/fhir/api-keys"],
  });

  const { data: adtMessages = [], isLoading: messagesLoading } = useQuery<AdtMessage[]>({
    queryKey: ["/api/admin/fhir/adt/messages"],
    refetchInterval: 15000,
  });

  const { data: integrations = [] } = useQuery<Integration[]>({
    queryKey: ["/api/admin/fhir/integrations"],
  });

  const { data: adtStats } = useQuery<AdtStats>({
    queryKey: ["/api/admin/fhir/adt/stats"],
    refetchInterval: 30000,
  });

  // ════════════════════════════════════════════════════════════════════════
  // Mutations
  // ════════════════════════════════════════════════════════════════════════

  const createKeyMutation = useMutation({
    mutationFn: async (data: { name: string; scopes: string[]; expiresInDays?: number }) => {
      const res = await fetch("/api/admin/fhir/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, organizationId: 1 }),
      });
      if (!res.ok) throw new Error("Failed to create key");
      return res.json();
    },
    onSuccess: (data) => {
      setNewKeyResult(data.key);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fhir/api-keys"] });
      toast({ title: "API Key Created", description: "Copy the key now — it won't be shown again." });
    },
  });

  const revokeKeyMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/admin/fhir/api-keys/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to revoke");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fhir/api-keys"] });
      toast({ title: "Key Revoked" });
    },
  });

  const createIntMutation = useMutation({
    mutationFn: async (data: { name: string; facilityName: string; type: string }) => {
      const res = await fetch("/api/admin/fhir/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create");
      return res.json();
    },
    onSuccess: () => {
      setNewIntDialog(false);
      queryClient.invalidateQueries({ queryKey: ["/api/admin/fhir/integrations"] });
      toast({ title: "Integration Created" });
    },
  });

  // ════════════════════════════════════════════════════════════════════════
  // Helpers
  // ════════════════════════════════════════════════════════════════════════

  const statusBadge = (status: string) => {
    switch (status) {
      case "processed": return <Badge className="bg-green-600"><CheckCircle2 className="h-3 w-3 mr-1" />Processed</Badge>;
      case "unmatched": return <Badge variant="outline" className="text-yellow-600 border-yellow-300"><AlertTriangle className="h-3 w-3 mr-1" />Unmatched</Badge>;
      case "error": return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Error</Badge>;
      case "processing": return <Badge variant="outline"><RefreshCw className="h-3 w-3 mr-1 animate-spin" />Processing</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  const eventLabel: Record<string, string> = {
    A01: "Admission", A02: "Transfer", A03: "Discharge",
    A04: "Registration", A08: "Update", A11: "Cancel Admit", A13: "Cancel Discharge",
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied to clipboard" });
  };

  // ════════════════════════════════════════════════════════════════════════
  // Render
  // ════════════════════════════════════════════════════════════════════════

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">FHIR Interoperability</h1>
        <p className="text-muted-foreground">Manage healthcare data exchange, ADT feeds, and API access</p>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
              <Server className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{integrations.filter(i => i.is_active).length}</p>
              <p className="text-xs text-muted-foreground">Active Integrations</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
              <Activity className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{adtStats?.summary?.last_24h || 0}</p>
              <p className="text-xs text-muted-foreground">Messages (24h)</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-yellow-100 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{adtStats?.summary?.unmatched || 0}</p>
              <p className="text-xs text-muted-foreground">Unmatched</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
              <Key className="h-5 w-5 text-purple-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{apiKeys.filter(k => k.is_active).length}</p>
              <p className="text-xs text-muted-foreground">Active API Keys</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="integrations">
        <TabsList>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="adt">ADT Feed</TabsTrigger>
          <TabsTrigger value="api-keys">API Keys</TabsTrigger>
          <TabsTrigger value="logs">Message Log</TabsTrigger>
        </TabsList>

        {/* ═══ Integrations Tab ═══ */}
        <TabsContent value="integrations" className="space-y-4 mt-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">Connected Systems</h2>
            <Dialog open={newIntDialog} onOpenChange={setNewIntDialog}>
              <DialogTrigger asChild>
                <Button size="sm"><Plus className="h-4 w-4 mr-1" /> Add Integration</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add FHIR Integration</DialogTitle>
                  <DialogDescription>Configure a new connection to an external health system.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label>Integration Name</Label>
                    <Input value={intName} onChange={e => setIntName(e.target.value)} placeholder="e.g., Memorial Hospital ADT" />
                  </div>
                  <div>
                    <Label>Facility Name</Label>
                    <Input value={intFacility} onChange={e => setIntFacility(e.target.value)} placeholder="e.g., Memorial Hospital" />
                  </div>
                  <div>
                    <Label>Integration Type</Label>
                    <Select value={intType} onValueChange={setIntType}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="adt_feed">ADT Feed</SelectItem>
                        <SelectItem value="fhir_api">FHIR R4 API</SelectItem>
                        <SelectItem value="hl7v2">HL7v2 Interface</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setNewIntDialog(false)}>Cancel</Button>
                  <Button onClick={() => createIntMutation.mutate({ name: intName, facilityName: intFacility, type: intType })} disabled={!intName || !intFacility}>
                    Create Integration
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          {integrations.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                <Server className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No integrations configured</p>
                <p className="text-sm">Add a connection to start receiving ADT feeds or exchanging FHIR data.</p>
              </CardContent>
            </Card>
          ) : (
            integrations.map(int => (
              <Card key={int.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className={`w-3 h-3 rounded-full ${int.is_active ? "bg-green-500" : "bg-slate-300"}`} />
                    <div>
                      <p className="font-medium">{int.name}</p>
                      <p className="text-sm text-muted-foreground">{int.facility_name} &middot; {int.type.replace("_", " ").toUpperCase()}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span>{int.messages_24h} msgs/24h</span>
                    {int.last_message_at && (
                      <span>Last: {new Date(int.last_message_at).toLocaleString()}</span>
                    )}
                    <Badge variant={int.is_active ? "default" : "outline"}>
                      {int.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* ═══ ADT Feed Tab ═══ */}
        <TabsContent value="adt" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><BarChart3 className="h-5 w-5" /> ADT Feed Analytics</CardTitle>
              <CardDescription>Hospital event processing statistics for the last 30 days</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center p-3 bg-slate-50 rounded-lg">
                  <p className="text-2xl font-bold">{adtStats?.summary?.total_messages || 0}</p>
                  <p className="text-xs text-muted-foreground">Total Messages</p>
                </div>
                <div className="text-center p-3 bg-green-50 rounded-lg">
                  <p className="text-2xl font-bold text-green-600">{adtStats?.summary?.processed || 0}</p>
                  <p className="text-xs text-muted-foreground">Processed</p>
                </div>
                <div className="text-center p-3 bg-yellow-50 rounded-lg">
                  <p className="text-2xl font-bold text-yellow-600">{adtStats?.summary?.unmatched || 0}</p>
                  <p className="text-xs text-muted-foreground">Unmatched</p>
                </div>
                <div className="text-center p-3 bg-red-50 rounded-lg">
                  <p className="text-2xl font-bold text-red-600">{adtStats?.summary?.errors || 0}</p>
                  <p className="text-xs text-muted-foreground">Errors</p>
                </div>
              </div>

              {adtStats?.eventBreakdown && adtStats.eventBreakdown.length > 0 && (
                <div className="mt-6">
                  <h4 className="text-sm font-medium mb-3">Event Type Breakdown</h4>
                  <div className="space-y-2">
                    {adtStats.eventBreakdown.map(e => (
                      <div key={e.event_type} className="flex items-center justify-between">
                        <span className="text-sm">{eventLabel[e.event_type] || e.event_type} ({e.event_type})</span>
                        <Badge variant="outline">{e.count}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Webhook Endpoints</CardTitle>
              <CardDescription>Configure your hospital systems to send ADT events to these endpoints</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="p-3 bg-slate-50 rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">FHIR R4 ADT Webhook</p>
                    <code className="text-xs text-muted-foreground">POST /api/admin/fhir/adt/webhook</code>
                  </div>
                  <Badge>JSON</Badge>
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">HL7v2 ADT Endpoint</p>
                    <code className="text-xs text-muted-foreground">POST /api/admin/fhir/adt/hl7</code>
                  </div>
                  <Badge variant="outline">HL7v2</Badge>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Both endpoints require the <code>X-Webhook-Secret</code> header for authentication.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ═══ API Keys Tab ═══ */}
        <TabsContent value="api-keys" className="space-y-4 mt-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold">FHIR API Keys</h2>
            <Dialog open={newKeyDialog} onOpenChange={(open) => { setNewKeyDialog(open); if (!open) { setNewKeyResult(null); setShowKey(false); } }}>
              <DialogTrigger asChild>
                <Button size="sm"><Plus className="h-4 w-4 mr-1" /> Generate Key</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{newKeyResult ? "API Key Generated" : "Generate FHIR API Key"}</DialogTitle>
                  <DialogDescription>
                    {newKeyResult
                      ? "Copy this key now. It will not be shown again."
                      : "Create a new API key for external system access to the FHIR API."}
                  </DialogDescription>
                </DialogHeader>
                {newKeyResult ? (
                  <div className="space-y-4">
                    <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                      <div className="flex items-center gap-2 mb-2">
                        <Shield className="h-4 w-4 text-yellow-600" />
                        <span className="text-sm font-medium text-yellow-800">Save this key securely</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs break-all bg-white p-2 rounded">
                          {showKey ? newKeyResult : "lh_fhir_" + "•".repeat(40)}
                        </code>
                        <Button variant="ghost" size="sm" onClick={() => setShowKey(!showKey)}>
                          {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => copyToClipboard(newKeyResult)}>
                          <Copy className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <Label>Key Name</Label>
                      <Input value={keyName} onChange={e => setKeyName(e.target.value)} placeholder="e.g., Epic EHR Integration" />
                    </div>
                    <div>
                      <Label>Permissions</Label>
                      <Select value={keyScopes} onValueChange={setKeyScopes}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="read">Read Only</SelectItem>
                          <SelectItem value="read,write">Read & Write</SelectItem>
                          <SelectItem value="*">Full Access</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Expiration (days, optional)</Label>
                      <Input type="number" value={keyExpiry} onChange={e => setKeyExpiry(e.target.value)} placeholder="e.g., 365" />
                    </div>
                  </div>
                )}
                <DialogFooter>
                  {newKeyResult ? (
                    <Button onClick={() => { setNewKeyDialog(false); setNewKeyResult(null); setShowKey(false); }}>Done</Button>
                  ) : (
                    <>
                      <Button variant="outline" onClick={() => setNewKeyDialog(false)}>Cancel</Button>
                      <Button
                        onClick={() => createKeyMutation.mutate({
                          name: keyName,
                          scopes: keyScopes.split(","),
                          expiresInDays: keyExpiry ? parseInt(keyExpiry) : undefined,
                        })}
                        disabled={!keyName || createKeyMutation.isPending}
                      >
                        {createKeyMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                        Generate Key
                      </Button>
                    </>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>

          {keysLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : apiKeys.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                <Key className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No API keys generated</p>
              </CardContent>
            </Card>
          ) : (
            apiKeys.map(key => (
              <Card key={key.id} className={!key.is_active ? "opacity-60" : ""}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <Key className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="font-medium">{key.name}</p>
                      <p className="text-xs text-muted-foreground">
                        <code>{key.key_preview}</code> &middot; Scopes: {Array.isArray(key.scopes) ? key.scopes.join(", ") : key.scopes}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {key.last_used_at && (
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Last used {new Date(key.last_used_at).toLocaleDateString()}
                      </span>
                    )}
                    {key.is_active ? (
                      <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700" onClick={() => revokeKeyMutation.mutate(key.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : (
                      <Badge variant="outline" className="text-red-500">Revoked</Badge>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* ═══ Message Log Tab ═══ */}
        <TabsContent value="logs" className="space-y-4 mt-4">
          <h2 className="text-lg font-semibold">ADT Message Log</h2>
          {messagesLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : adtMessages.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No ADT messages received yet</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {adtMessages.map(msg => (
                <Card key={msg.id}>
                  <CardContent className="p-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Badge variant="outline" className="font-mono text-xs">{msg.event_type}</Badge>
                      <div>
                        <p className="text-sm font-medium">
                          {eventLabel[msg.event_type] || msg.event_type}: {msg.patient_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {msg.sending_facility} &middot; {new Date(msg.received_at).toLocaleString()}
                          {msg.matched_patient_name && <span className="text-green-600"> &middot; Matched: {msg.matched_patient_name}</span>}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {statusBadge(msg.status)}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
