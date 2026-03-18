/**
 * Clinic Selector — Persistent dropdown showing which clinic's Twilio number
 * will be used for outbound calls. Shows CNAM display name and phone number.
 */

import { useVoice } from "./VoiceProvider";

function formatPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return e164;
}

export function ClinicSelector() {
  const { selectedClinicId, setSelectedClinicId, clinicPhones, selectedClinicPhone } = useVoice();

  if (clinicPhones.length === 0) {
    return null;
  }

  // Deduplicate by clinicId (show one entry per clinic)
  const uniqueClinics = clinicPhones.reduce((acc, cp) => {
    if (!acc.find(c => c.clinicId === cp.clinicId)) acc.push(cp);
    return acc;
  }, [] as typeof clinicPhones);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="clinic-selector" className="text-xs text-gray-500 font-medium">
        Calling as:
      </label>
      <select
        id="clinic-selector"
        value={selectedClinicId || ""}
        onChange={(e) => setSelectedClinicId(parseInt(e.target.value, 10))}
        className="text-sm border border-gray-300 rounded-md px-2 py-1 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
      >
        {uniqueClinics.map((cp) => (
          <option key={cp.clinicId} value={cp.clinicId}>
            {cp.cnamDisplayName || `Clinic #${cp.clinicId}`} — {formatPhone(cp.twilioPhoneNumber)}
          </option>
        ))}
      </select>
      {selectedClinicPhone && (
        <span className="text-xs text-gray-500">
          {selectedClinicPhone.cnamDisplayName} ({formatPhone(selectedClinicPhone.twilioPhoneNumber)})
        </span>
      )}
    </div>
  );
}
