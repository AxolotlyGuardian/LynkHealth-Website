/**
 * Telehealth Page
 *
 * Main page for managing and conducting video visits.
 * Provides:
 * - List of scheduled/active video visits
 * - Quick-launch for new video visits
 * - Video room with chat and notes
 * - Visit history with analytics
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Video, Plus, Clock, CheckCircle2, XCircle, Users,
  Phone, Calendar, Loader2, ArrowLeft, FileText,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import VideoRoom from "@/components/telehealth/VideoRoom";
import ChatPanel from "@/components/telehealth/ChatPanel";
import VisitNotes from "@/components/telehealth/VisitNotes";

interface VideoRoomData {
  id: number;
  room_sid: string;
  room_name: string;
  patient_id: number;
  provider_id: number;
  patient_name: string;
  provider_name: string;
  status: "waiting" | "in_progress" | "completed" | "cancelled";
  scheduled_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration: number | null;
  waiting_count: number;
  created_at: string;
}

export default function TelehealthPage() {
  const queryClient = useQueryClient();
  const [activeRoom, setActiveRoom] = useState<VideoRoomData | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [view, setView] = useState<"list" | "video" | "notes">("list");

  // Fetch today's video visits
  const { data: rooms = [], isLoading } = useQuery<VideoRoomData[]>({
    queryKey: ["/api/telehealth/rooms", "today"],
    queryFn: () => fetch("/api/telehealth/rooms?today=true").then(r => r.json()),
    refetchInterval: 10000,
  });

  // Start visit mutation
  const startMutation = useMutation({
    mutationFn: async (roomId: number) => {
      const res = await fetch(`/api/telehealth/rooms/${roomId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error("Failed to start");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/telehealth/rooms"] });
    },
  });

  // End visit mutation
  const endMutation = useMutation({
    mutationFn: async (roomId: number) => {
      const res = await fetch(`/api/telehealth/rooms/${roomId}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) throw new Error("Failed to end");
      return res.json();
    },
    onSuccess: () => {
      setView("list");
      setActiveRoom(null);
      queryClient.invalidateQueries({ queryKey: ["/api/telehealth/rooms"] });
    },
  });

  const handleJoinRoom = (room: VideoRoomData) => {
    setActiveRoom(room);
    setView("video");
  };

  const handleEndCall = () => {
    if (activeRoom) {
      endMutation.mutate(activeRoom.id);
    }
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case "waiting":
        return <Badge variant="outline" className="text-yellow-600 border-yellow-300 bg-yellow-50"><Clock className="h-3 w-3 mr-1" /> Waiting</Badge>;
      case "in_progress":
        return <Badge className="bg-green-600"><Video className="h-3 w-3 mr-1" /> In Progress</Badge>;
      case "completed":
        return <Badge variant="outline" className="text-slate-500"><CheckCircle2 className="h-3 w-3 mr-1" /> Completed</Badge>;
      case "cancelled":
        return <Badge variant="outline" className="text-red-500"><XCircle className="h-3 w-3 mr-1" /> Cancelled</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Video view
  if (view === "video" && activeRoom) {
    return (
      <div className="h-screen flex">
        <div className="flex-1 relative">
          <VideoRoom
            roomId={activeRoom.id}
            roomName={activeRoom.room_name}
            token=""
            identity="provider"
            displayName={activeRoom.provider_name || "Provider"}
            userType="provider"
            onEnd={handleEndCall}
            onChatToggle={() => setChatOpen(prev => !prev)}
            chatOpen={chatOpen}
          />
        </div>
        {chatOpen && (
          <ChatPanel
            roomId={activeRoom.id}
            currentUserId={activeRoom.provider_id}
            currentUserType="provider"
            currentUserName={activeRoom.provider_name || "Provider"}
            onClose={() => setChatOpen(false)}
          />
        )}
      </div>
    );
  }

  // Notes view
  if (view === "notes" && activeRoom) {
    return (
      <div className="p-6">
        <Button variant="ghost" className="mb-4" onClick={() => { setView("list"); setActiveRoom(null); }}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Visits
        </Button>
        <VisitNotes roomId={activeRoom.id} />
      </div>
    );
  }

  // List view
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Telehealth</h1>
          <p className="text-muted-foreground">Manage and conduct video visits</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
              <Calendar className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{rooms.length}</p>
              <p className="text-xs text-muted-foreground">Today's Visits</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
              <Video className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{rooms.filter(r => r.status === "in_progress").length}</p>
              <p className="text-xs text-muted-foreground">Active Now</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-yellow-100 flex items-center justify-center">
              <Users className="h-5 w-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{rooms.filter(r => r.status === "waiting").length}</p>
              <p className="text-xs text-muted-foreground">In Waiting Room</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center">
              <CheckCircle2 className="h-5 w-5 text-slate-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{rooms.filter(r => r.status === "completed").length}</p>
              <p className="text-xs text-muted-foreground">Completed</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Visit List */}
      <Tabs defaultValue="active">
        <TabsList>
          <TabsTrigger value="active">Active & Waiting</TabsTrigger>
          <TabsTrigger value="completed">Completed</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>

        <TabsContent value="active" className="space-y-3 mt-4">
          {isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : rooms.filter(r => ["waiting", "in_progress"].includes(r.status)).length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                <Video className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No active video visits</p>
              </CardContent>
            </Card>
          ) : (
            rooms.filter(r => ["waiting", "in_progress"].includes(r.status)).map(room => (
              <Card key={room.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 font-bold">
                      {room.patient_name?.charAt(0) || "P"}
                    </div>
                    <div>
                      <p className="font-medium">{room.patient_name || "Patient"}</p>
                      <p className="text-sm text-muted-foreground">with {room.provider_name || "Provider"}</p>
                    </div>
                    {statusBadge(room.status)}
                    {room.waiting_count > 0 && (
                      <Badge variant="outline" className="text-yellow-600">
                        {room.waiting_count} waiting
                      </Badge>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {room.status === "waiting" && (
                      <Button
                        size="sm"
                        onClick={() => { startMutation.mutate(room.id); handleJoinRoom(room); }}
                        disabled={startMutation.isPending}
                      >
                        <Phone className="h-4 w-4 mr-1" /> Start Visit
                      </Button>
                    )}
                    {room.status === "in_progress" && (
                      <Button size="sm" onClick={() => handleJoinRoom(room)}>
                        <Video className="h-4 w-4 mr-1" /> Rejoin
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="completed" className="space-y-3 mt-4">
          {rooms.filter(r => r.status === "completed").length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground">
                <p>No completed visits today</p>
              </CardContent>
            </Card>
          ) : (
            rooms.filter(r => r.status === "completed").map(room => (
              <Card key={room.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-bold">
                      {room.patient_name?.charAt(0) || "P"}
                    </div>
                    <div>
                      <p className="font-medium">{room.patient_name || "Patient"}</p>
                      <p className="text-sm text-muted-foreground">
                        {room.duration ? `${Math.round(room.duration / 60)} min` : "—"} &middot; {room.provider_name}
                      </p>
                    </div>
                    {statusBadge(room.status)}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { setActiveRoom(room); setView("notes"); }}
                  >
                    <FileText className="h-4 w-4 mr-1" /> View Notes
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="all" className="space-y-3 mt-4">
          {rooms.map(room => (
            <Card key={room.id}>
              <CardContent className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center font-bold">
                    {room.patient_name?.charAt(0) || "P"}
                  </div>
                  <div>
                    <p className="font-medium">{room.patient_name || "Patient"}</p>
                    <p className="text-sm text-muted-foreground">{room.provider_name}</p>
                  </div>
                  {statusBadge(room.status)}
                </div>
                <span className="text-xs text-muted-foreground">
                  {new Date(room.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
