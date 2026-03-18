/**
 * ClickToCall — Clickable phone number that initiates an outbound call.
 *
 * Usage:
 *   <ClickToCall phoneNumber="+16015551234" patientId={42} patientName="John Doe" />
 */

import { useState } from "react";
import { useVoice } from "./VoiceProvider";

interface ClickToCallProps {
  phoneNumber: string;
  patientId?: number;
  patientName?: string;
  clinicId?: number;
  className?: string;
}

function formatPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return phone;
}

export function ClickToCall({ phoneNumber, patientId, patientName, clinicId, className }: ClickToCallProps) {
  const { deviceStatus, selectedClinicId, activeCall, makeCall, error, setError } = useVoice();
  const [isDialing, setIsDialing] = useState(false);

  const handleClick = async () => {
    const targetClinic = clinicId || selectedClinicId;

    if (!targetClinic) {
      setError("Please select a clinic before making a call.");
      return;
    }

    if (deviceStatus !== "ready") {
      setError("Phone is not ready. Please wait for initialization.");
      return;
    }

    if (activeCall && activeCall.status !== "disconnected") {
      setError("A call is already in progress. End the current call first.");
      return;
    }

    // Warn if clinic mismatch
    if (clinicId && selectedClinicId && clinicId !== selectedClinicId) {
      const confirmed = window.confirm(
        "This patient belongs to a different clinic than your currently selected outbound number. Continue anyway?"
      );
      if (!confirmed) return;
    }

    setIsDialing(true);
    setError(null);

    try {
      await makeCall({
        toNumber: phoneNumber,
        patientId,
        patientName,
        clinicId: targetClinic,
      });
    } finally {
      setIsDialing(false);
    }
  };

  const isReady = deviceStatus === "ready";
  const isBusy = activeCall && activeCall.status !== "disconnected";

  return (
    <button
      onClick={handleClick}
      disabled={!isReady || !!isBusy || isDialing}
      title={
        !isReady
          ? "Phone not ready"
          : isBusy
          ? "Call in progress"
          : `Call ${patientName || phoneNumber}`
      }
      className={`inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 hover:underline disabled:text-gray-400 disabled:cursor-not-allowed transition-colors ${className || ""}`}
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
        <path fillRule="evenodd" d="M2 3.5A1.5 1.5 0 013.5 2h1.148a1.5 1.5 0 011.465 1.175l.716 3.223a1.5 1.5 0 01-1.052 1.767l-.933.267c-.41.117-.643.555-.48.95a11.542 11.542 0 006.254 6.254c.395.163.833-.07.95-.48l.267-.933a1.5 1.5 0 011.767-1.052l3.223.716A1.5 1.5 0 0118 15.352V16.5a1.5 1.5 0 01-1.5 1.5H15c-1.149 0-2.263-.15-3.326-.43A13.022 13.022 0 012.43 8.326 13.019 13.019 0 012 5V3.5z" clipRule="evenodd" />
      </svg>
      <span className="text-sm">{isDialing ? "Dialing..." : formatPhone(phoneNumber)}</span>
    </button>
  );
}
