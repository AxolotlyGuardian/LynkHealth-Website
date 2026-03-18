/**
 * Device Status Indicator — Shows phone ready/disconnected state
 */

import { useVoice } from "./VoiceProvider";

export function DeviceStatusIndicator() {
  const { deviceStatus, initDevice } = useVoice();

  if (deviceStatus === "ready") {
    return (
      <div className="flex items-center gap-1.5 text-xs">
        <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
        <span className="text-green-700 font-medium">Phone Ready</span>
      </div>
    );
  }

  if (deviceStatus === "initializing") {
    return (
      <div className="flex items-center gap-1.5 text-xs">
        <span className="h-2 w-2 rounded-full bg-yellow-500 animate-pulse" />
        <span className="text-yellow-700 font-medium">Connecting...</span>
      </div>
    );
  }

  if (deviceStatus === "error") {
    return (
      <div className="flex items-center gap-1.5 text-xs">
        <span className="h-2 w-2 rounded-full bg-red-500" />
        <button onClick={initDevice} className="text-red-700 font-medium hover:underline">
          Phone Unavailable — Retry
        </button>
      </div>
    );
  }

  // offline
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className="h-2 w-2 rounded-full bg-gray-400" />
      <span className="text-gray-500 font-medium">Phone Offline</span>
    </div>
  );
}
