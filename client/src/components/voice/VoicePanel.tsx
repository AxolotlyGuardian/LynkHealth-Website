/**
 * VoicePanel — Top-bar voice controls for the portal.
 *
 * Shows: ClinicSelector, DeviceStatusIndicator, AudioSettings toggle.
 * Also renders the floating ActiveCallBar, InboundCallNotification,
 * and PostCallLoggingForm overlays.
 */

import { useState } from "react";
import { useVoice } from "./VoiceProvider";
import { DeviceStatusIndicator } from "./DeviceStatusIndicator";
import { ClinicSelector } from "./ClinicSelector";
import { ActiveCallBar } from "./ActiveCallBar";
import { InboundCallNotification } from "./InboundCallNotification";
import { PostCallLoggingForm } from "./PostCallLoggingForm";
import { AudioSettings } from "./AudioSettings";

export function VoicePanel() {
  const { error, setError, clinicPhones } = useVoice();
  const [showAudioSettings, setShowAudioSettings] = useState(false);

  // Don't render if no clinic phones are configured
  if (clinicPhones.length === 0) return null;

  return (
    <>
      {/* Top bar controls */}
      <div className="flex items-center gap-4 px-4 py-2 bg-gray-50 border-b border-gray-200">
        <ClinicSelector />
        <div className="flex-1" />
        <DeviceStatusIndicator />
        <button
          onClick={() => setShowAudioSettings(true)}
          className="p-1.5 rounded hover:bg-gray-200 text-gray-500 transition-colors"
          title="Audio Settings"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
            <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
          </svg>
        </button>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mx-4 mt-2 p-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700 ml-2">
            &times;
          </button>
        </div>
      )}

      {/* Floating overlays */}
      <ActiveCallBar />
      <InboundCallNotification />
      <PostCallLoggingForm />

      {/* Audio settings modal */}
      {showAudioSettings && (
        <AudioSettings onClose={() => setShowAudioSettings(false)} />
      )}
    </>
  );
}
