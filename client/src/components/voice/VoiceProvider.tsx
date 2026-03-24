/**
 * Voice Provider — Shared context for all Twilio Voice components
 *
 * Wraps the useTwilioDevice hook in a React context so that
 * ActiveCallBar, InboundCallNotification, ClickToCall, ClinicSelector,
 * and PostCallLoggingForm can all share the same device/call state.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useTwilioDevice, DeviceStatus, CallStatus, ActiveCallInfo, IncomingCallInfo } from "../../hooks/use-twilio-device";
import { adminFetch, getAdminUser, hasPermission } from "../../lib/admin-auth";

interface ClinicPhone {
  id: number;
  clinicId: number;
  twilioPhoneNumber: string;
  cnamDisplayName: string | null;
  phoneLabel: string | null;
  isDefaultOutbound: boolean;
  inboundRouting: string;
}

interface VoiceContextType {
  // Device state
  deviceStatus: DeviceStatus;
  initDevice: () => Promise<void>;

  // Active call
  activeCall: ActiveCallInfo | null;
  makeCall: (params: { toNumber: string; patientId?: number; patientName?: string; patientPhoneId?: number; clinicId: number }) => Promise<unknown>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  sendDtmf: (digit: string) => void;
  clearCall: () => void;

  // Inbound calls
  incomingCall: IncomingCallInfo | null;
  acceptIncomingCall: () => void;
  rejectIncomingCall: () => void;

  // Clinic selector
  selectedClinicId: number | null;
  setSelectedClinicId: (id: number) => void;
  clinicPhones: ClinicPhone[];
  selectedClinicPhone: ClinicPhone | null;

  // Post-call logging
  showPostCallForm: boolean;
  setShowPostCallForm: (show: boolean) => void;

  // Error
  error: string | null;
  setError: (err: string | null) => void;
}

const VoiceContext = createContext<VoiceContextType | null>(null);

export function useVoice(): VoiceContextType {
  const ctx = useContext(VoiceContext);
  if (!ctx) {
    throw new Error("useVoice must be used within a VoiceProvider");
  }
  return ctx;
}

export function VoiceProvider({ children }: { children: React.ReactNode }) {
  const device = useTwilioDevice();
  const [selectedClinicId, setSelectedClinicId] = useState<number | null>(null);
  const [clinicPhones, setClinicPhones] = useState<ClinicPhone[]>([]);
  const [showPostCallForm, setShowPostCallForm] = useState(false);

  const canMakeCalls = hasPermission("MAKE_VOICE_CALLS");

  // Fetch clinic phone configs
  useEffect(() => {
    if (!canMakeCalls) return;

    async function loadClinicPhones() {
      try {
        const res = await adminFetch("/api/voice/clinic-phones");
        if (res.ok) {
          const data = await res.json();
          setClinicPhones(data.clinicPhones || []);

          // Auto-select first clinic if none selected
          if (!selectedClinicId && data.clinicPhones.length > 0) {
            const user = getAdminUser();
            // Use activePracticeId → clinicId on phone → phone's own id (sentinel for global phone)
            const defaultClinic = user?.activePracticeId || data.clinicPhones[0].clinicId || data.clinicPhones[0].id;
            setSelectedClinicId(defaultClinic);
          }
        }
      } catch (err) {
        console.error("[Voice] Failed to load clinic phones:", err);
      }
    }

    loadClinicPhones();
  }, [canMakeCalls]);

  // Initialize device when a clinic is selected
  useEffect(() => {
    if (canMakeCalls && selectedClinicId && device.deviceStatus === "offline") {
      device.initDevice();
    }
  }, [canMakeCalls, selectedClinicId]);

  // Show post-call form when call ends
  useEffect(() => {
    if (device.activeCall?.status === "disconnected") {
      setShowPostCallForm(true);
    }
  }, [device.activeCall?.status]);

  const selectedClinicPhone = clinicPhones.find(cp => cp.clinicId === selectedClinicId) || null;

  const contextValue: VoiceContextType = {
    deviceStatus: device.deviceStatus,
    initDevice: device.initDevice,
    activeCall: device.activeCall,
    makeCall: device.makeCall,
    endCall: device.endCall,
    toggleMute: device.toggleMute,
    sendDtmf: device.sendDtmf,
    clearCall: device.clearCall,
    incomingCall: device.incomingCall,
    acceptIncomingCall: device.acceptIncomingCall,
    rejectIncomingCall: device.rejectIncomingCall,
    selectedClinicId,
    setSelectedClinicId,
    clinicPhones,
    selectedClinicPhone,
    showPostCallForm,
    setShowPostCallForm,
    error: device.error,
    setError: device.setError,
  };

  return (
    <VoiceContext.Provider value={contextValue}>
      {children}
    </VoiceContext.Provider>
  );
}
