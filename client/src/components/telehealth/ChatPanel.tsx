/**
 * ChatPanel Component
 *
 * In-call chat sidebar for text communication during video visits.
 * Messages are persisted server-side and associated with the visit record.
 */
import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Send, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ChatMessage {
  id: number;
  senderId: number;
  senderType: "provider" | "patient";
  senderName: string;
  message: string;
  sentAt: string;
}

interface ChatPanelProps {
  roomId: number;
  currentUserId: number;
  currentUserType: "provider" | "patient";
  currentUserName: string;
  onClose: () => void;
}

export default function ChatPanel({
  roomId, currentUserId, currentUserType, currentUserName, onClose,
}: ChatPanelProps) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Fetch chat history with polling
  const { data: messages = [] } = useQuery<ChatMessage[]>({
    queryKey: ["/api/telehealth/rooms", roomId, "chat"],
    queryFn: () => fetch(`/api/telehealth/rooms/${roomId}/chat`).then(r => r.json()),
    refetchInterval: 2000,
  });

  // Send message mutation
  const sendMutation = useMutation({
    mutationFn: async (text: string) => {
      const res = await fetch(`/api/telehealth/rooms/${roomId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderId: currentUserId,
          senderType: currentUserType,
          senderName: currentUserName,
          message: text,
        }),
      });
      if (!res.ok) throw new Error("Failed to send");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/telehealth/rooms", roomId, "chat"] });
      setMessage("");
    },
  });

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const trimmed = message.trim();
    if (trimmed) {
      sendMutation.mutate(trimmed);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white border-l w-80">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <h3 className="font-semibold text-sm">In-Call Chat</h3>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose} aria-label="Close chat">
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <p className="text-center text-sm text-muted-foreground py-8">
            No messages yet. Start the conversation.
          </p>
        )}
        {messages.map((msg) => {
          const isOwn = msg.senderId === currentUserId;
          return (
            <div key={msg.id} className={`flex flex-col ${isOwn ? "items-end" : "items-start"}`}>
              <span className="text-[10px] text-muted-foreground mb-0.5">{msg.senderName}</span>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
                isOwn ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-900"
              }`}>
                {msg.message}
              </div>
              <span className="text-[10px] text-muted-foreground mt-0.5">
                {new Date(msg.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="p-3 border-t">
        <form
          className="flex gap-2"
          onSubmit={(e) => { e.preventDefault(); handleSend(); }}
        >
          <Input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 text-sm"
            maxLength={1000}
            aria-label="Chat message"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!message.trim() || sendMutation.isPending}
            aria-label="Send message"
          >
            {sendMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
