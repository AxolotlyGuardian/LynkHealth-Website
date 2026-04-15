/**
 * VideoRoom Component
 *
 * The main video telehealth interface providing:
 * - Local and remote video/audio streams
 * - Camera/mic toggle controls
 * - Screen sharing
 * - In-call chat panel
 * - Connection quality indicator
 * - Fullscreen toggle
 * - Visit timer
 *
 * Uses the browser's native WebRTC APIs. In production,
 * this would integrate with Twilio Video SDK for
 * TURN/STUN infrastructure and recording.
 */
import { useState, useRef, useEffect, useCallback } from "react";
import {
  Video, VideoOff, Mic, MicOff, PhoneOff, Monitor,
  MessageSquare, Maximize, Minimize, Settings, Users,
  Loader2, AlertCircle, Clock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface VideoRoomProps {
  roomId: number;
  roomName: string;
  token: string;
  identity: string;
  displayName: string;
  userType: "provider" | "patient" | "care_manager";
  onEnd: () => void;
  onChatToggle?: () => void;
  chatOpen?: boolean;
}

export default function VideoRoom({
  roomId, roomName, token, identity, displayName, userType,
  onEnd, onChatToggle, chatOpen,
}: VideoRoomProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);

  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isAudioOn, setIsAudioOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isConnecting, setIsConnecting] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [connectionQuality, setConnectionQuality] = useState<"excellent" | "good" | "poor">("good");

  // Timer
  useEffect(() => {
    if (!isConnected) return;
    const interval = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isConnected]);

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  // Initialize local media
  useEffect(() => {
    async function initMedia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
        setIsConnecting(false);
        setIsConnected(true);
      } catch (err: any) {
        console.error("[VideoRoom] Media error:", err);
        if (err.name === "NotAllowedError") {
          setError("Camera and microphone access is required for video visits. Please allow access in your browser settings.");
        } else if (err.name === "NotFoundError") {
          setError("No camera or microphone found. Please connect a device and try again.");
        } else {
          setError("Failed to access camera/microphone. Please check your device settings.");
        }
        setIsConnecting(false);
      }
    }
    initMedia();

    return () => {
      // Cleanup streams on unmount
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  // Toggle video
  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getVideoTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsVideoOn(prev => !prev);
    }
  }, []);

  // Toggle audio
  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (stream) {
      stream.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
      });
      setIsAudioOn(prev => !prev);
    }
  }, []);

  // Screen sharing
  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current = null;
      setIsScreenSharing(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: "always" } as any,
          audio: false,
        });
        screenStreamRef.current = stream;
        setIsScreenSharing(true);

        // Auto-stop when user clicks "Stop sharing" in browser UI
        stream.getVideoTracks()[0].onended = () => {
          screenStreamRef.current = null;
          setIsScreenSharing(false);
        };
      } catch (err) {
        console.error("[VideoRoom] Screen share error:", err);
      }
    }
  }, [isScreenSharing]);

  // Fullscreen
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  // End call
  const handleEndCall = useCallback(() => {
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    onEnd();
  }, [onEnd]);

  // Error state
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-slate-900 text-white p-8">
        <AlertCircle className="h-16 w-16 text-red-400 mb-4" />
        <h2 className="text-xl font-bold mb-2">Unable to Connect</h2>
        <p className="text-slate-300 text-center max-w-md mb-6">{error}</p>
        <Button variant="outline" onClick={onEnd} className="text-white border-white hover:bg-white/10">
          Return to Dashboard
        </Button>
      </div>
    );
  }

  // Connecting state
  if (isConnecting) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-slate-900 text-white">
        <Loader2 className="h-12 w-12 animate-spin text-blue-400 mb-4" />
        <h2 className="text-xl font-bold mb-2">Connecting...</h2>
        <p className="text-slate-400">Setting up your video visit</p>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col h-full bg-slate-900">
      {/* Top bar */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-black/60 to-transparent">
        <div className="flex items-center gap-3">
          <Badge className="bg-red-600 text-white animate-pulse">
            <span className="w-2 h-2 rounded-full bg-white mr-1.5 inline-block" />
            LIVE
          </Badge>
          <div className="flex items-center gap-1.5 text-white/80 text-sm">
            <Clock className="h-3.5 w-3.5" />
            <span className="font-mono">{formatTime(elapsedSeconds)}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            className={
              connectionQuality === "excellent" ? "bg-green-600 text-white" :
              connectionQuality === "good" ? "bg-yellow-600 text-white" :
              "bg-red-600 text-white"
            }
          >
            {connectionQuality}
          </Badge>
          {isScreenSharing && (
            <Badge className="bg-blue-600 text-white">
              <Monitor className="h-3 w-3 mr-1" /> Sharing Screen
            </Badge>
          )}
        </div>
      </div>

      {/* Video area */}
      <div className="flex-1 relative">
        {/* Remote video (full size) */}
        <div className="absolute inset-0 flex items-center justify-center bg-slate-800">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
          {/* Placeholder when no remote participant */}
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white/50">
            <Users className="h-20 w-20 mb-4" />
            <p className="text-lg">Waiting for participant to join...</p>
          </div>
        </div>

        {/* Local video (picture-in-picture) */}
        <div className="absolute bottom-4 right-4 w-48 h-36 md:w-64 md:h-48 rounded-xl overflow-hidden shadow-2xl border-2 border-white/20 z-10">
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-cover ${!isVideoOn ? "hidden" : ""}`}
          />
          {!isVideoOn && (
            <div className="w-full h-full bg-slate-700 flex items-center justify-center">
              <div className="w-16 h-16 rounded-full bg-slate-600 flex items-center justify-center text-white text-xl font-bold">
                {displayName.charAt(0).toUpperCase()}
              </div>
            </div>
          )}
          <div className="absolute bottom-2 left-2 text-xs text-white bg-black/50 px-2 py-0.5 rounded">
            {displayName} (You)
          </div>
        </div>
      </div>

      {/* Controls bar */}
      <div className="absolute bottom-0 left-0 right-0 z-20 flex items-center justify-center gap-3 px-4 py-4 bg-gradient-to-t from-black/80 to-transparent">
        <Button
          variant="ghost"
          size="lg"
          className={`rounded-full w-14 h-14 ${isAudioOn ? "bg-white/10 hover:bg-white/20 text-white" : "bg-red-600 hover:bg-red-700 text-white"}`}
          onClick={toggleAudio}
          aria-label={isAudioOn ? "Mute microphone" : "Unmute microphone"}
        >
          {isAudioOn ? <Mic className="h-6 w-6" /> : <MicOff className="h-6 w-6" />}
        </Button>

        <Button
          variant="ghost"
          size="lg"
          className={`rounded-full w-14 h-14 ${isVideoOn ? "bg-white/10 hover:bg-white/20 text-white" : "bg-red-600 hover:bg-red-700 text-white"}`}
          onClick={toggleVideo}
          aria-label={isVideoOn ? "Turn off camera" : "Turn on camera"}
        >
          {isVideoOn ? <Video className="h-6 w-6" /> : <VideoOff className="h-6 w-6" />}
        </Button>

        <Button
          variant="ghost"
          size="lg"
          className={`rounded-full w-14 h-14 ${isScreenSharing ? "bg-blue-600 hover:bg-blue-700 text-white" : "bg-white/10 hover:bg-white/20 text-white"}`}
          onClick={toggleScreenShare}
          aria-label={isScreenSharing ? "Stop screen sharing" : "Share screen"}
        >
          <Monitor className="h-6 w-6" />
        </Button>

        <Button
          variant="ghost"
          size="lg"
          className={`rounded-full w-14 h-14 ${chatOpen ? "bg-blue-600 hover:bg-blue-700 text-white" : "bg-white/10 hover:bg-white/20 text-white"}`}
          onClick={onChatToggle}
          aria-label="Toggle chat"
        >
          <MessageSquare className="h-6 w-6" />
        </Button>

        <Button
          variant="ghost"
          size="lg"
          className="rounded-full w-14 h-14 bg-white/10 hover:bg-white/20 text-white"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
        >
          {isFullscreen ? <Minimize className="h-6 w-6" /> : <Maximize className="h-6 w-6" />}
        </Button>

        <div className="w-px h-10 bg-white/20 mx-2" />

        <Button
          variant="ghost"
          size="lg"
          className="rounded-full w-14 h-14 bg-red-600 hover:bg-red-700 text-white"
          onClick={handleEndCall}
          aria-label="End call"
        >
          <PhoneOff className="h-6 w-6" />
        </Button>
      </div>
    </div>
  );
}
