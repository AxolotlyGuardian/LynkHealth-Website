/**
 * Care Team Messages Tab
 * Internal communication thread for the care team on a specific patient.
 * Supports: posting notes, pinning important messages, deleting own messages.
 * This is INTERNAL ONLY — not visible to the patient.
 */
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  MessageSquare, Pin, Trash2, Send, AlertTriangle,
  Lock, ChevronDown
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";

interface CareTeamMessage {
  id: number;
  patientId: number;
  authorId: number;
  authorName: string;
  message: string;
  messageType: string;
  isPinned: boolean;
  createdAt: string;
}

interface CareTeamMessagesTabProps {
  patientId: number;
}

const MESSAGE_TYPES = [
  { value: "note", label: "Note", color: "bg-slate-100 text-slate-700" },
  { value: "alert", label: "Alert", color: "bg-red-100 text-red-700" },
  { value: "task", label: "Task", color: "bg-blue-100 text-blue-700" },
  { value: "handoff", label: "Handoff", color: "bg-purple-100 text-purple-700" },
  { value: "escalation", label: "Escalation", color: "bg-orange-100 text-orange-700" },
];

function getTypeStyle(type: string) {
  return MESSAGE_TYPES.find(t => t.value === type)?.color || "bg-slate-100 text-slate-700";
}

export function CareTeamMessagesTab({ patientId }: CareTeamMessagesTabProps) {
  const [messages, setMessages] = useState<CareTeamMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [messageType, setMessageType] = useState("note");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const getAuthHeader = () => {
    const token = localStorage.getItem("lynk_admin_token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const currentUserId = (() => {
    try { return JSON.parse(localStorage.getItem("lynk_admin_user") || "{}").id; }
    catch { return null; }
  })();

  const fetchMessages = async () => {
    try {
      const res = await fetch(`/api/clinical/patients/${patientId}/messages`, {
        headers: getAuthHeader() as any,
      });
      if (!res.ok) throw new Error("Failed to load messages");
      const data = await res.json();
      setMessages(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMessages();
    // Poll for new messages every 30 seconds
    const interval = setInterval(fetchMessages, 30000);
    return () => clearInterval(interval);
  }, [patientId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/clinical/patients/${patientId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeader() as any },
        body: JSON.stringify({ message: newMessage.trim(), messageType }),
      });
      if (!res.ok) throw new Error("Failed to post message");
      const msg = await res.json();
      setMessages(prev => [...prev, msg]);
      setNewMessage("");
      setMessageType("note");
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePin = async (msgId: number, currentlyPinned: boolean) => {
    try {
      const res = await fetch(`/api/clinical/messages/${msgId}/pin`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeader() as any },
        body: JSON.stringify({ isPinned: !currentlyPinned }),
      });
      if (!res.ok) throw new Error("Failed to pin message");
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, isPinned: !currentlyPinned } : m));
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  };

  const handleDelete = async (msgId: number) => {
    if (!confirm("Delete this message? This cannot be undone.")) return;
    try {
      const res = await fetch(`/api/clinical/messages/${msgId}`, {
        method: "DELETE",
        headers: getAuthHeader() as any,
      });
      if (!res.ok) throw new Error("Failed to delete message");
      setMessages(prev => prev.filter(m => m.id !== msgId));
    } catch (e: any) {
      toast({ title: "Error", description: e.message, variant: "destructive" });
    }
  };

  const pinnedMessages = messages.filter(m => m.isPinned);
  const regularMessages = messages.filter(m => !m.isPinned);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48 text-muted-foreground">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mr-2" />
        Loading messages...
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-[500px]">
      {/* Internal-only banner */}
      <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3 text-xs text-amber-800">
        <Lock className="w-3.5 h-3.5 flex-shrink-0" />
        <span><strong>Internal only.</strong> These messages are visible to care team members only — not to the patient.</span>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg flex items-center gap-2 mb-3">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* Pinned messages */}
      {pinnedMessages.length > 0 && (
        <div className="mb-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground flex items-center gap-1">
            <Pin className="w-3 h-3" /> Pinned
          </p>
          {pinnedMessages.map(msg => (
            <MessageBubble
              key={msg.id}
              msg={msg}
              isOwn={msg.authorId === currentUserId}
              onPin={handlePin}
              onDelete={handleDelete}
              pinned
            />
          ))}
        </div>
      )}

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto space-y-3 pr-1 mb-3 max-h-[380px]">
        {regularMessages.length === 0 && pinnedMessages.length === 0 && (
          <div className="text-center text-muted-foreground py-12">
            <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="text-sm">No messages yet. Start the conversation below.</p>
          </div>
        )}
        {regularMessages.map(msg => (
          <MessageBubble
            key={msg.id}
            msg={msg}
            isOwn={msg.authorId === currentUserId}
            onPin={handlePin}
            onDelete={handleDelete}
          />
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Compose area */}
      <form onSubmit={handleSubmit} className="border-t pt-3 space-y-2">
        <div className="flex gap-2 flex-wrap">
          {MESSAGE_TYPES.map(t => (
            <button
              key={t.value}
              type="button"
              onClick={() => setMessageType(t.value)}
              className={`text-xs px-2 py-1 rounded-full border transition-all ${
                messageType === t.value
                  ? `${t.color} border-transparent font-medium`
                  : "bg-white border-slate-200 text-slate-500 hover:border-slate-300"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Textarea
            value={newMessage}
            onChange={e => setNewMessage(e.target.value)}
            placeholder="Add a care team note, task, or alert..."
            className="resize-none min-h-[72px] text-sm"
            onKeyDown={e => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSubmit(e as any);
            }}
          />
          <Button type="submit" size="icon" className="self-end h-9 w-9 flex-shrink-0" disabled={submitting || !newMessage.trim()}>
            <Send className="w-4 h-4" />
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Press Ctrl+Enter to send</p>
      </form>
    </div>
  );
}

interface MessageBubbleProps {
  msg: CareTeamMessage;
  isOwn: boolean;
  onPin: (id: number, pinned: boolean) => void;
  onDelete: (id: number) => void;
  pinned?: boolean;
}

function MessageBubble({ msg, isOwn, onPin, onDelete, pinned }: MessageBubbleProps) {
  const typeStyle = getTypeStyle(msg.messageType);
  const timeAgo = formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true });

  return (
    <div className={`group flex gap-2 ${isOwn ? "flex-row-reverse" : "flex-row"}`}>
      {/* Avatar */}
      <div className="w-7 h-7 rounded-full bg-slate-200 flex items-center justify-center text-xs font-medium text-slate-600 flex-shrink-0 mt-1">
        {msg.authorName.split(" ").map(n => n[0]).join("").substring(0, 2).toUpperCase()}
      </div>

      <div className={`flex-1 max-w-[85%] ${isOwn ? "items-end" : "items-start"} flex flex-col`}>
        <div className="flex items-center gap-2 mb-1">
          <span className="text-xs font-medium text-slate-700">{msg.authorName}</span>
          <Badge className={`text-[10px] px-1.5 py-0 h-4 ${typeStyle}`} variant="outline">
            {msg.messageType}
          </Badge>
          <span className="text-[10px] text-muted-foreground">{timeAgo}</span>
        </div>

        <div className={`relative rounded-lg px-3 py-2 text-sm ${
          isOwn ? "bg-primary text-primary-foreground" : "bg-slate-100 text-slate-800"
        } ${pinned ? "ring-1 ring-amber-300" : ""}`}>
          <p className="whitespace-pre-wrap break-words">{msg.message}</p>

          {/* Actions (show on hover) */}
          <div className={`absolute top-1 ${isOwn ? "left-1" : "right-1"} hidden group-hover:flex gap-1`}>
            <button
              onClick={() => onPin(msg.id, msg.isPinned)}
              className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                msg.isPinned
                  ? "bg-amber-200 text-amber-700"
                  : "bg-white/80 text-slate-500 hover:text-amber-600"
              }`}
              title={msg.isPinned ? "Unpin" : "Pin"}
            >
              <Pin className="w-3 h-3" />
            </button>
            {isOwn && (
              <button
                onClick={() => onDelete(msg.id)}
                className="w-5 h-5 rounded bg-white/80 text-slate-500 hover:text-red-600 flex items-center justify-center transition-colors"
                title="Delete"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
