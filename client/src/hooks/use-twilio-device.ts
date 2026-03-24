/**
 * Twilio Voice Device Hook
 *
 * Manages the Twilio Voice SDK Device lifecycle:
 * - Token fetching and auto-refresh
 * - Device registration and event handling
 * - Outbound call initiation
 * - Inbound call handling
 * - Connection state management
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { Device, Call } from "@twilio/voice-sdk";
import { adminFetch } from "../lib/admin-auth";

export type DeviceStatus = "initializing" | "ready" | "offline" | "error";
export type CallStatus = "idle" | "connecting" | "ringing" | "in_progress" | "disconnected";

export interface IncomingCallInfo {
  call: Call;
  fromNumber: string;
  patient?: { id: number; firstName: string; lastName: string; practiceId: number } | null;
}

export interface ActiveCallInfo {
  call: Call;
  callSid?: string;
  callLogId?: number;
  direction: "outbound" | "inbound";
  toNumber?: string;
  fromNumber?: string;
  patientId?: number;
  patientName?: string;
  patientPhoneId?: number;
  clinicId?: number;
  cnamDisplayName?: string;
  status: CallStatus;
  startTime?: Date;
  isMuted: boolean;
}

export function useTwilioDevice() {
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus>("offline");
  const [activeCall, setActiveCall] = useState<ActiveCallInfo | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deviceRef = useRef<Device | null>(null);
  const tokenRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Fetch a new Twilio token ──────────────────────────────────────────
  const fetchToken = useCallback(async (): Promise<string | null> => {
    try {
      const res = await adminFetch("/api/voice/token", { method: "POST" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Failed to fetch token");
      }
      const data = await res.json();
      return data.token;
    } catch (err: any) {
      console.error("[TwilioDevice] Token fetch failed:", err.message);
      setError(err.message);
      return null;
    }
  }, []);

  // ── Schedule token refresh (50 minutes — well before 1hr expiry) ──────
  const scheduleTokenRefresh = useCallback(() => {
    if (tokenRefreshTimerRef.current) {
      clearTimeout(tokenRefreshTimerRef.current);
    }
    tokenRefreshTimerRef.current = setTimeout(async () => {
      const newToken = await fetchToken();
      if (newToken && deviceRef.current) {
        deviceRef.current.updateToken(newToken);
        scheduleTokenRefresh();
      }
    }, 50 * 60 * 1000);
  }, [fetchToken]);

  // ── Initialize / teardown the device ──────────────────────────────────
  const initDevice = useCallback(async () => {
    setDeviceStatus("initializing");
    setError(null);

    const token = await fetchToken();
    if (!token) {
      setDeviceStatus("error");
      return;
    }

    // Destroy existing device if any
    if (deviceRef.current) {
      deviceRef.current.destroy();
    }

    const device = new Device(token, {
      logLevel: 1,
      codecPreferences: [Call.Codec.Opus, Call.Codec.PCMU],
      closeProtection: true,
    });

    device.on("registered", () => {
      setDeviceStatus("ready");
      setError(null);
    });

    device.on("unregistered", () => {
      setDeviceStatus("offline");
    });

    device.on("error", (err: any) => {
      console.error("[TwilioDevice] Error:", err.message);
      setError(err.message);
      setDeviceStatus("error");
    });

    device.on("tokenWillExpire", async () => {
      const newToken = await fetchToken();
      if (newToken) {
        device.updateToken(newToken);
      }
    });

    // Handle incoming calls
    device.on("incoming", async (call: Call) => {
      const fromNumber = call.parameters.From || "Unknown";

      // Look up patient by phone
      let patient = null;
      try {
        const res = await adminFetch(`/api/voice/patient-lookup?phone=${encodeURIComponent(fromNumber)}`);
        if (res.ok) {
          const data = await res.json();
          patient = data.patient;
        }
      } catch {}

      setIncomingCall({ call, fromNumber, patient });
    });

    await device.register();
    deviceRef.current = device;
    scheduleTokenRefresh();
  }, [fetchToken, scheduleTokenRefresh]);

  // ── Destroy device on unmount ─────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (tokenRefreshTimerRef.current) {
        clearTimeout(tokenRefreshTimerRef.current);
      }
      if (deviceRef.current) {
        deviceRef.current.destroy();
        deviceRef.current = null;
      }
    };
  }, []);

  // ── Helper to attach call event listeners ────────────────────────────
  const attachCallListeners = useCallback((call: Call, direction: "outbound" | "inbound", meta: Partial<ActiveCallInfo>) => {
    const updateStatus = (status: CallStatus) => {
      setActiveCall(prev => prev ? { ...prev, status } : null);
    };

    call.on("ringing", () => updateStatus("ringing"));

    call.on("accept", () => {
      setActiveCall(prev => prev ? { ...prev, status: "in_progress", startTime: new Date() } : null);
    });

    call.on("disconnect", () => {
      updateStatus("disconnected");
    });

    call.on("cancel", () => {
      updateStatus("disconnected");
    });

    call.on("error", (err: any) => {
      console.error("[TwilioDevice] Call error:", err.message);
      setError(err.message);
      updateStatus("disconnected");
    });

    setActiveCall({
      call,
      direction,
      status: "connecting",
      isMuted: false,
      ...meta,
    });
  }, []);

  // ── Make outbound call ────────────────────────────────────────────────
  const makeCall = useCallback(async (params: {
    toNumber: string;
    patientId?: number;
    patientName?: string;
    patientPhoneId?: number;
    clinicId: number;
  }) => {
    if (!deviceRef.current || deviceStatus !== "ready") {
      setError("Phone is not ready. Please wait for initialization.");
      return null;
    }

    if (activeCall && activeCall.status !== "disconnected") {
      setError("A call is already in progress.");
      return null;
    }

    try {
      // First, create the call via our API
      const res = await adminFetch("/api/voice/call", {
        method: "POST",
        body: JSON.stringify({
          toNumber: params.toNumber,
          patientId: params.patientId,
          clinicId: params.clinicId,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Failed to initiate call");
      }

      const data = await res.json();

      // Connect via the Twilio Device SDK (this is the actual call)
      // Use PhoneTo to avoid conflict with Twilio's standard To param (TwiML App SID)
      const call = await deviceRef.current.connect({
        params: {
          PhoneTo: params.toNumber,
          PatientId: String(params.patientId || ""),
          ClinicId: String(params.clinicId),
          CallLogId: String(data.callLogId || ""),
        },
      });

      attachCallListeners(call, "outbound", {
        callLogId: data.callLogId,
        toNumber: params.toNumber,
        fromNumber: data.fromNumber,
        patientId: params.patientId,
        patientName: params.patientName,
        patientPhoneId: params.patientPhoneId,
        clinicId: params.clinicId,
        cnamDisplayName: data.cnamDisplayName,
      });

      return data;
    } catch (err: any) {
      console.error("[TwilioDevice] makeCall failed:", err.message);
      setError(err.message);
      return null;
    }
  }, [deviceStatus, activeCall, attachCallListeners]);

  // ── Accept incoming call ──────────────────────────────────────────────
  const acceptIncomingCall = useCallback(() => {
    if (!incomingCall) return;

    incomingCall.call.accept();
    attachCallListeners(incomingCall.call, "inbound", {
      fromNumber: incomingCall.fromNumber,
      patientId: incomingCall.patient?.id,
      patientName: incomingCall.patient ? `${incomingCall.patient.firstName} ${incomingCall.patient.lastName}` : undefined,
      clinicId: incomingCall.patient?.practiceId,
    });
    setIncomingCall(null);
  }, [incomingCall, attachCallListeners]);

  // ── Reject incoming call ──────────────────────────────────────────────
  const rejectIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    incomingCall.call.reject();
    setIncomingCall(null);
  }, [incomingCall]);

  // ── End active call ───────────────────────────────────────────────────
  const endCall = useCallback(async () => {
    if (!activeCall) return;

    activeCall.call.disconnect();

    // Also end via API for server-side cleanup
    if (activeCall.callSid) {
      try {
        await adminFetch(`/api/voice/call/${activeCall.callSid}/end`, { method: "POST" });
      } catch {}
    }
  }, [activeCall]);

  // ── Mute / unmute ─────────────────────────────────────────────────────
  const toggleMute = useCallback(() => {
    if (!activeCall) return;
    const newMuted = !activeCall.isMuted;
    activeCall.call.mute(newMuted);
    setActiveCall(prev => prev ? { ...prev, isMuted: newMuted } : null);
  }, [activeCall]);

  // ── Send DTMF digit ──────────────────────────────────────────────────
  const sendDtmf = useCallback((digit: string) => {
    if (!activeCall) return;
    activeCall.call.sendDigits(digit);
  }, [activeCall]);

  // ── Clear completed call ──────────────────────────────────────────────
  const clearCall = useCallback(() => {
    setActiveCall(null);
    setError(null);
  }, []);

  return {
    deviceStatus,
    activeCall,
    incomingCall,
    error,
    initDevice,
    makeCall,
    acceptIncomingCall,
    rejectIncomingCall,
    endCall,
    toggleMute,
    sendDtmf,
    clearCall,
    setError,
  };
}
