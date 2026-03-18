/**
 * ActiveCallBar — Floating bar shown during an active call.
 *
 * Displays: patient name, phone number, call status, duration timer,
 * mute button, DTMF keypad toggle, and end call button.
 */

import { useState, useEffect, useRef } from "react";
import { useVoice } from "./VoiceProvider";

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits.startsWith("1")) return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  return phone;
}

const DTMF_KEYS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["*", "0", "#"],
];

export function ActiveCallBar() {
  const { activeCall, endCall, toggleMute, sendDtmf } = useVoice();
  const [elapsed, setElapsed] = useState(0);
  const [showKeypad, setShowKeypad] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Duration timer
  useEffect(() => {
    if (activeCall?.status === "in_progress" && activeCall.startTime) {
      timerRef.current = setInterval(() => {
        const diff = Math.floor((Date.now() - activeCall.startTime!.getTime()) / 1000);
        setElapsed(diff);
      }, 1000);
    } else {
      setElapsed(0);
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [activeCall?.status, activeCall?.startTime]);

  if (!activeCall || activeCall.status === "disconnected") {
    return null;
  }

  const statusLabel = {
    connecting: "Connecting...",
    ringing: "Ringing...",
    in_progress: "Connected",
    idle: "",
    disconnected: "Call Ended",
  }[activeCall.status];

  const displayName = activeCall.patientName || formatPhone(activeCall.toNumber || activeCall.fromNumber || "");

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 text-white shadow-2xl border-t border-gray-700">
      <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
        {/* Left: Call info */}
        <div className="flex items-center gap-3 min-w-0">
          <div className={`h-3 w-3 rounded-full flex-shrink-0 ${
            activeCall.status === "in_progress" ? "bg-green-500 animate-pulse" :
            activeCall.status === "ringing" ? "bg-yellow-500 animate-pulse" :
            "bg-blue-500 animate-pulse"
          }`} />
          <div className="min-w-0">
            <div className="font-medium text-sm truncate">{displayName}</div>
            <div className="text-xs text-gray-400 flex items-center gap-2">
              <span>{statusLabel}</span>
              {activeCall.status === "in_progress" && (
                <span className="font-mono">{formatDuration(elapsed)}</span>
              )}
              {activeCall.direction === "inbound" && (
                <span className="bg-blue-600 px-1.5 py-0.5 rounded text-xs">Inbound</span>
              )}
            </div>
          </div>
        </div>

        {/* Center: CNAM info */}
        {activeCall.cnamDisplayName && (
          <div className="hidden md:block text-xs text-gray-400">
            Calling as: {activeCall.cnamDisplayName}
          </div>
        )}

        {/* Right: Controls */}
        <div className="flex items-center gap-2">
          {/* Mute */}
          <button
            onClick={toggleMute}
            className={`p-2 rounded-full transition-colors ${
              activeCall.isMuted ? "bg-red-600 text-white" : "bg-gray-700 hover:bg-gray-600 text-gray-200"
            }`}
            title={activeCall.isMuted ? "Unmute" : "Mute"}
          >
            {activeCall.isMuted ? (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M9.547 3.062A.75.75 0 0110.75 3.75v12.5a.75.75 0 01-1.203.596L5.703 13.5H3.167a.75.75 0 01-.75-.75v-5.5a.75.75 0 01.75-.75h2.536l3.844-3.346zM13.28 7.22a.75.75 0 10-1.06 1.06L13.94 10l-1.72 1.72a.75.75 0 101.06 1.06L15 11.06l1.72 1.72a.75.75 0 101.06-1.06L16.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L15 8.94l-1.72-1.72z" />
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M10.5 3.75a.75.75 0 00-1.264-.546L5.203 6.75H2.667a.75.75 0 00-.75.75v5.5c0 .414.336.75.75.75h2.536l4.033 3.546A.75.75 0 0010.5 16.75V3.75zM14.325 6.724a.75.75 0 10-1.15.962 5.48 5.48 0 010 6.628.75.75 0 001.15.962 6.98 6.98 0 000-8.552z" />
              </svg>
            )}
          </button>

          {/* DTMF Keypad toggle */}
          <button
            onClick={() => setShowKeypad(!showKeypad)}
            className={`p-2 rounded-full transition-colors ${
              showKeypad ? "bg-blue-600 text-white" : "bg-gray-700 hover:bg-gray-600 text-gray-200"
            }`}
            title="Keypad"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M9.25 3a.75.75 0 01.75.75v.5a.75.75 0 01-1.5 0v-.5A.75.75 0 019.25 3zm0 4a.75.75 0 01.75.75v.5a.75.75 0 01-1.5 0v-.5A.75.75 0 019.25 7zm.75 4.75a.75.75 0 00-1.5 0v.5a.75.75 0 001.5 0v-.5zm-4.75-8a.75.75 0 01.75.75v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.75-.75zm.75 4.75a.75.75 0 00-1.5 0v.5a.75.75 0 001.5 0v-.5zM5.25 11a.75.75 0 01.75.75v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.75-.75zm8.75-7.25a.75.75 0 00-1.5 0v.5a.75.75 0 001.5 0v-.5zM13.25 7a.75.75 0 01.75.75v.5a.75.75 0 01-1.5 0v-.5a.75.75 0 01.75-.75zm.75 4.75a.75.75 0 00-1.5 0v.5a.75.75 0 001.5 0v-.5z" clipRule="evenodd" />
            </svg>
          </button>

          {/* End Call */}
          <button
            onClick={endCall}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-full font-medium text-sm transition-colors"
          >
            End Call
          </button>
        </div>
      </div>

      {/* DTMF Keypad dropdown */}
      {showKeypad && (
        <div className="max-w-4xl mx-auto px-4 pb-3">
          <div className="inline-grid grid-cols-3 gap-1 bg-gray-800 rounded-lg p-2">
            {DTMF_KEYS.map((row, ri) =>
              row.map((key) => (
                <button
                  key={key}
                  onClick={() => sendDtmf(key)}
                  className="w-12 h-10 rounded bg-gray-700 hover:bg-gray-600 text-white font-mono text-lg transition-colors"
                >
                  {key}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
