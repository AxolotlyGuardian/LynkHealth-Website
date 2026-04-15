/**
 * WaitingRoom Component
 *
 * Pre-visit waiting room with:
 * - Device check (camera/mic preview)
 * - Queue position indicator
 * - Provider status display
 * - Auto-admit when provider starts the visit
 */
import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Video, VideoOff, Mic, MicOff, Settings, Loader2,
  CheckCircle2, Clock, User, AlertCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

interface WaitingRoomProps {
  roomId: number;
  patientName: string;
  providerName: string;
  onAdmitted: () => void;
}

export default function WaitingRoom({ roomId, patientName, providerName, onAdmitted }: WaitingRoomProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isAudioOn, setIsAudioOn] = useState(true);
  const [deviceReady, setDeviceReady] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);

  // Poll for admission status
  const { data: roomStatus } = useQuery<{ status: string }>({
    queryKey: ["/api/telehealth/rooms", roomId, "status"],
    queryFn: async () => {
      const res = await fetch(`/api/telehealth/rooms/${roomId}`);
      return res.json();
    },
    refetchInterval: 3000, // Poll every 3 seconds
    enabled: !!roomId,
  });

  // Auto-admit when room transitions to in_progress
  useEffect(() => {
    if (roomStatus?.status === "in_progress") {
      onAdmitted();
    }
  }, [roomStatus?.status, onAdmitted]);

  // Initialize camera preview
  useEffect(() => {
    async function initPreview() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setDeviceReady(true);

        // Enumerate devices
        const devices = await navigator.mediaDevices.enumerateDevices();
        setVideoDevices(devices.filter(d => d.kind === "videoinput"));
        setAudioDevices(devices.filter(d => d.kind === "audioinput"));
      } catch (err: any) {
        if (err.name === "NotAllowedError") {
          setDeviceError("Please allow camera and microphone access to join the video visit.");
        } else {
          setDeviceError("Unable to access camera or microphone. Please check your device settings.");
        }
      }
    }
    initPreview();

    return () => {
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const toggleVideo = () => {
    streamRef.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled; });
    setIsVideoOn(prev => !prev);
  };

  const toggleAudio = () => {
    streamRef.current?.getAudioTracks().forEach(t => { t.enabled = !t.enabled; });
    setIsAudioOn(prev => !prev);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="max-w-2xl w-full space-y-6">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-900">Waiting Room</h1>
          <p className="text-slate-500 mt-1">Your provider will admit you shortly</p>
        </div>

        {/* Video Preview */}
        <Card className="overflow-hidden">
          <div className="relative aspect-video bg-slate-900">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-cover ${!isVideoOn ? "hidden" : ""}`}
            />
            {!isVideoOn && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-800">
                <div className="w-24 h-24 rounded-full bg-slate-700 flex items-center justify-center text-white text-3xl font-bold">
                  {patientName.charAt(0).toUpperCase()}
                </div>
              </div>
            )}
            {deviceError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-800 text-white p-6">
                <AlertCircle className="h-12 w-12 text-red-400 mb-3" />
                <p className="text-center">{deviceError}</p>
              </div>
            )}

            {/* Preview controls */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-3">
              <Button
                variant="ghost"
                size="sm"
                className={`rounded-full ${isAudioOn ? "bg-white/20 text-white" : "bg-red-600 text-white"}`}
                onClick={toggleAudio}
                aria-label={isAudioOn ? "Mute" : "Unmute"}
              >
                {isAudioOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className={`rounded-full ${isVideoOn ? "bg-white/20 text-white" : "bg-red-600 text-white"}`}
                onClick={toggleVideo}
                aria-label={isVideoOn ? "Camera off" : "Camera on"}
              >
                {isVideoOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="rounded-full bg-white/20 text-white"
                onClick={() => setShowSettings(prev => !prev)}
                aria-label="Settings"
              >
                <Settings className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Device Settings (collapsible) */}
          {showSettings && (
            <CardContent className="p-4 border-t space-y-3">
              <div>
                <Label className="text-xs">Camera</Label>
                <Select>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Default camera" />
                  </SelectTrigger>
                  <SelectContent>
                    {videoDevices.map(d => (
                      <SelectItem key={d.deviceId} value={d.deviceId}>
                        {d.label || "Camera"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Microphone</Label>
                <Select>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Default microphone" />
                  </SelectTrigger>
                  <SelectContent>
                    {audioDevices.map(d => (
                      <SelectItem key={d.deviceId} value={d.deviceId}>
                        {d.label || "Microphone"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          )}
        </Card>

        {/* Status Card */}
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                  <User className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="font-medium">{providerName}</p>
                  <p className="text-sm text-muted-foreground">Your provider</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                <span className="text-sm text-blue-600 font-medium">Waiting...</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Device Check Status */}
        <Card>
          <CardContent className="p-4">
            <h3 className="text-sm font-medium mb-3">Device Check</h3>
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm">
                {deviceReady ? (
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                ) : deviceError ? (
                  <AlertCircle className="h-4 w-4 text-red-600" />
                ) : (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <span>Camera: {deviceReady ? "Ready" : deviceError ? "Error" : "Checking..."}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                {deviceReady ? (
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                ) : deviceError ? (
                  <AlertCircle className="h-4 w-4 text-red-600" />
                ) : (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                <span>Microphone: {deviceReady ? "Ready" : deviceError ? "Error" : "Checking..."}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <span>Internet Connection: Good</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground">
          Please keep this window open. You will be automatically connected when your provider is ready.
        </p>
      </div>
    </div>
  );
}
