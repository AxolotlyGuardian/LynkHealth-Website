/**
 * InboundCallNotification — Shown when an incoming call arrives.
 *
 * Displays caller phone number, auto-identified patient info (if matched),
 * and Accept / Decline buttons. Plays an audible ring tone.
 */

import { useEffect, useRef } from "react";
import { useVoice } from "./VoiceProvider";

function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits.startsWith("1")) return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  return phone;
}

export function InboundCallNotification() {
  const { incomingCall, acceptIncomingCall, rejectIncomingCall } = useVoice();
  const audioCtxRef = useRef<AudioContext | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);

  // Play a simple ring tone using Web Audio API
  useEffect(() => {
    if (!incomingCall) {
      // Stop ringing
      if (oscillatorRef.current) {
        oscillatorRef.current.stop();
        oscillatorRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
      return;
    }

    // Start ringing
    try {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;

      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = 440;
      gainNode.gain.value = 0.15;

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      // Ring pattern: 1s on, 2s off
      const now = ctx.currentTime;
      for (let i = 0; i < 10; i++) {
        gainNode.gain.setValueAtTime(0.15, now + i * 3);
        gainNode.gain.setValueAtTime(0, now + i * 3 + 1);
      }

      oscillator.start();
      oscillatorRef.current = oscillator;

      // Also request browser notification
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Incoming Call", {
          body: incomingCall.patient
            ? `${incomingCall.patient.firstName} ${incomingCall.patient.lastName}`
            : `Unknown Caller: ${formatPhone(incomingCall.fromNumber)}`,
          requireInteraction: true,
        });
      } else if ("Notification" in window && Notification.permission !== "denied") {
        Notification.requestPermission();
      }
    } catch (err) {
      console.warn("[Voice] Could not play ring tone:", err);
    }

    return () => {
      if (oscillatorRef.current) {
        try { oscillatorRef.current.stop(); } catch {}
        oscillatorRef.current = null;
      }
      if (audioCtxRef.current) {
        try { audioCtxRef.current.close(); } catch {}
        audioCtxRef.current = null;
      }
    };
  }, [incomingCall]);

  if (!incomingCall) return null;

  const { fromNumber, patient } = incomingCall;

  return (
    <div className="fixed top-4 right-4 z-[100] bg-white rounded-xl shadow-2xl border-2 border-green-500 p-4 w-80 animate-bounce-gentle">
      {/* Header */}
      <div className="text-center mb-3">
        <div className="inline-flex items-center justify-center w-12 h-12 bg-green-100 rounded-full mb-2">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6 text-green-600 animate-pulse">
            <path fillRule="evenodd" d="M1.5 4.5a3 3 0 013-3h1.372c.86 0 1.61.586 1.819 1.42l1.105 4.423a1.875 1.875 0 01-.694 1.955l-1.293.97c-.135.101-.164.249-.126.352a11.285 11.285 0 006.697 6.697c.103.038.25.009.352-.126l.97-1.293a1.875 1.875 0 011.955-.694l4.423 1.105c.834.209 1.42.959 1.42 1.82V19.5a3 3 0 01-3 3h-2.25C8.552 22.5 1.5 15.448 1.5 6.75V4.5z" clipRule="evenodd" />
          </svg>
        </div>
        <div className="text-sm font-semibold text-gray-500 uppercase tracking-wide">
          Incoming Call
        </div>
      </div>

      {/* Caller info */}
      <div className="text-center mb-4">
        {patient ? (
          <>
            <div className="text-lg font-bold text-gray-900">
              {patient.firstName} {patient.lastName}
            </div>
            <div className="text-sm text-gray-500">{formatPhone(fromNumber)}</div>
          </>
        ) : (
          <>
            <div className="text-lg font-bold text-gray-900">Unknown Caller</div>
            <div className="text-sm text-gray-500">{formatPhone(fromNumber)}</div>
          </>
        )}
      </div>

      {/* Action buttons */}
      <div className="flex gap-3">
        <button
          onClick={rejectIncomingCall}
          className="flex-1 py-2 bg-red-100 hover:bg-red-200 text-red-700 font-medium rounded-lg transition-colors text-sm"
        >
          Decline
        </button>
        <button
          onClick={acceptIncomingCall}
          className="flex-1 py-2 bg-green-600 hover:bg-green-700 text-white font-medium rounded-lg transition-colors text-sm"
        >
          Accept
        </button>
      </div>
    </div>
  );
}
