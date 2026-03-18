import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { adminFetch } from "@/lib/admin-auth";
import { apiRequest } from "@/lib/queryClient";
import { format, formatDistanceToNow } from "date-fns";
import { MessageSquare, Plus, Search, Pin, User, ChevronRight, X, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

interface Message {
  id: number;
  patientId: number;
  patientName: string | null;
  practiceId: number | null;
  authorId: number;
  authorName: string;
  message: string;
  messageType: string;
  isPinned: boolean;
  createdAt: string;
}

interface Patient {
  id: number;
  fullName: string;
  mrn: string | null;
}

const MESSAGE_TYPES = [
  { value: "note", label: "Note", color: "bg-slate-100 text-slate-700 border-slate-200" },
  { value: "handoff", label: "Handoff", color: "bg-blue-100 text-blue-700 border-blue-200" },
  { value: "alert", label: "Alert", color: "bg-red-100 text-red-700 border-red-200" },
  { value: "follow_up", label: "Follow-up", color: "bg-amber-100 text-amber-700 border-amber-200" },
];

const FILTER_TABS = [
  { value: "all", label: "All" },
  { value: "note", label: "Notes" },
  { value: "handoff", label: "Handoffs" },
  { value: "alert", label: "Alerts" },
  { value: "follow_up", label: "Follow-ups" },
  { value: "pinned", label: "Pinned" },
];

function typeStyle(type: string) {
  return MESSAGE_TYPES.find(t => t.value === type)?.color ?? "bg-slate-100 text-slate-600 border-slate-200";
}

function typeLabel(type: string) {
  return MESSAGE_TYPES.find(t => t.value === type)?.label ?? type;
}

function authorInitials(name: string) {
  return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
}

export default function MessagesInbox() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [newMsg, setNewMsg] = useState({ messageType: "note", message: "" });

  const { data: messages = [], isLoading } = useQuery<Message[]>({
    queryKey: ["/api/clinical/messages-inbox"],
    queryFn: () => adminFetch("/api/clinical/messages-inbox?limit=200").then(r => r.json()),
  });

  const { data: patientResults = [] } = useQuery<Patient[]>({
    queryKey: ["/api/clinical/patients", patientSearch],
    queryFn: () => adminFetch(`/api/clinical/patients?search=${encodeURIComponent(patientSearch)}&limit=10`).then(r => r.json()),
    enabled: patientSearch.length >= 2,
  });

  const sendMessage = useMutation({
    mutationFn: (data: any) => apiRequest("POST", "/api/clinical/messages-inbox", data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/clinical/messages-inbox"] });
      setShowNew(false);
      setSelectedPatient(null);
      setPatientSearch("");
      setNewMsg({ messageType: "note", message: "" });
      toast({ title: "Message sent" });
    },
    onError: () => toast({ title: "Failed to send message", variant: "destructive" }),
  });

  const filtered = messages.filter(m => {
    if (activeTab === "pinned" && !m.isPinned) return false;
    if (activeTab !== "all" && activeTab !== "pinned" && m.messageType !== activeTab) return false;
    if (search) {
      const s = search.toLowerCase();
      if (!m.patientName?.toLowerCase().includes(s) && !m.message?.toLowerCase().includes(s) && !m.authorName?.toLowerCase().includes(s)) return false;
    }
    return true;
  });

  const countFor = (tab: string) => {
    if (tab === "all") return messages.length;
    if (tab === "pinned") return messages.filter(m => m.isPinned).length;
    return messages.filter(m => m.messageType === tab).length;
  };

  return (
    <div className="flex flex-col h-full bg-slate-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center">
              <MessageSquare className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">Messages</h1>
              <p className="text-xs text-slate-500">Care team notes and handoffs across all patients</p>
            </div>
          </div>
          <Button onClick={() => setShowNew(true)} className="bg-teal-700 hover:bg-teal-800 text-white gap-2">
            <Plus className="w-4 h-4" /> New Message
          </Button>
        </div>

        {/* Filter tabs */}
        <div className="flex gap-1 mt-4 pt-3 border-t border-slate-100">
          {FILTER_TABS.map(tab => (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-full transition-colors flex items-center gap-1.5 ${
                activeTab === tab.value
                  ? "bg-teal-700 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                activeTab === tab.value ? "bg-white/20 text-white" : "bg-slate-200 text-slate-500"
              }`}>
                {countFor(tab.value)}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5">
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            placeholder="Search patient, author, or message..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9 h-8 text-sm"
          />
          {search && (
            <button className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setSearch("")}>
              <X className="w-3.5 h-3.5 text-slate-400" />
            </button>
          )}
        </div>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-auto px-6 py-4">
        {isLoading ? (
          <div className="text-center py-16 text-slate-400">Loading messages...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <MessageSquare className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500 font-medium">No messages found</p>
            <p className="text-sm text-slate-400 mt-1">
              {activeTab !== "all" ? `No ${typeLabel(activeTab).toLowerCase()} messages yet` : "Send a new message to get started"}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map(msg => (
              <div
                key={msg.id}
                className={`bg-white rounded-lg border transition-shadow hover:shadow-sm ${
                  msg.isPinned ? "border-amber-200 shadow-amber-50 shadow-sm" : "border-slate-200"
                }`}
              >
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      {/* Author avatar */}
                      <div className="w-8 h-8 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-xs font-semibold text-teal-700">{authorInitials(msg.authorName)}</span>
                      </div>

                      <div className="flex-1 min-w-0">
                        {/* Top row: patient + type + pin */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link href={`/clinical/patients/${msg.patientId}`}>
                            <span className="font-semibold text-slate-900 hover:text-teal-700 text-sm cursor-pointer">
                              {msg.patientName || "Unknown Patient"}
                            </span>
                          </Link>
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${typeStyle(msg.messageType)}`}>
                            {typeLabel(msg.messageType)}
                          </span>
                          {msg.isPinned && (
                            <span className="text-xs text-amber-600 flex items-center gap-1">
                              <Pin className="w-3 h-3" /> Pinned
                            </span>
                          )}
                        </div>

                        {/* Message content */}
                        <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">{msg.message}</p>

                        {/* Footer: author + time */}
                        <div className="flex items-center gap-2 mt-2 text-xs text-slate-400">
                          <User className="w-3 h-3" />
                          <span>{msg.authorName}</span>
                          <span>·</span>
                          <span title={msg.createdAt ? format(new Date(msg.createdAt), "MMM d, yyyy h:mm a") : ""}>
                            {msg.createdAt ? formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true }) : ""}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Go to patient */}
                    <Link href={`/clinical/patients/${msg.patientId}`}>
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-slate-400 hover:text-teal-700 flex-shrink-0">
                        <ChevronRight className="w-4 h-4" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Message Dialog */}
      <Dialog open={showNew} onOpenChange={setShowNew}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-indigo-600" /> New Message
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Patient search */}
            <div>
              <Label className="text-sm font-medium text-slate-700">Patient *</Label>
              {selectedPatient ? (
                <div className="mt-1.5 flex items-center justify-between px-3 py-2 rounded-lg border border-teal-200 bg-teal-50">
                  <span className="font-medium text-slate-800 text-sm">{selectedPatient.fullName}</span>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => { setSelectedPatient(null); setPatientSearch(""); }}>
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="mt-1.5 relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    placeholder="Search patient name or MRN..."
                    value={patientSearch}
                    onChange={e => setPatientSearch(e.target.value)}
                    className="pl-9"
                  />
                  {patientSearch.length >= 2 && patientResults.length > 0 && (
                    <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {patientResults.map((p: any) => (
                        <button
                          key={p.id}
                          className="w-full px-3 py-2 text-left hover:bg-slate-50 text-sm border-b border-slate-100 last:border-0"
                          onClick={() => { setSelectedPatient(p); setPatientSearch(""); }}
                        >
                          <span className="font-medium">{p.fullName}</span>
                          {p.mrn && <span className="text-slate-400 ml-2 text-xs">MRN: {p.mrn}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <Label className="text-sm font-medium text-slate-700">Message Type</Label>
              <Select value={newMsg.messageType} onValueChange={v => setNewMsg(m => ({ ...m, messageType: v }))}>
                <SelectTrigger className="mt-1.5">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MESSAGE_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-sm font-medium text-slate-700">Message *</Label>
              <Textarea
                placeholder="Type your message..."
                value={newMsg.message}
                onChange={e => setNewMsg(m => ({ ...m, message: e.target.value }))}
                className="mt-1.5 resize-none"
                rows={4}
                onKeyDown={e => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    if (selectedPatient && newMsg.message.trim()) {
                      sendMessage.mutate({ patientId: selectedPatient.id, ...newMsg });
                    }
                  }
                }}
              />
              <p className="text-xs text-slate-400 mt-1">⌘+Enter to send</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowNew(false)}>Cancel</Button>
            <Button
              className="bg-teal-700 hover:bg-teal-800 text-white gap-2"
              disabled={!selectedPatient || !newMsg.message.trim() || sendMessage.isPending}
              onClick={() => {
                if (!selectedPatient || !newMsg.message.trim()) return;
                sendMessage.mutate({ patientId: selectedPatient.id, ...newMsg });
              }}
            >
              <Send className="w-4 h-4" />
              {sendMessage.isPending ? "Sending..." : "Send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
