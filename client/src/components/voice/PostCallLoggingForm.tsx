/**
 * PostCallLoggingForm — Inline form shown after a call ends.
 *
 * Logs call details, then enforces the post-call workflow:
 * after logging, always opens the PostCallModal to require follow-up scheduling.
 */

import { useState, useMemo } from "react";
import { useVoice } from "./VoiceProvider";
import { adminFetch } from "../../lib/admin-auth";
import { PostCallModal } from "@/components/clinical/post-call-modal";
import type { PatientPhoneSuggestion } from "@/components/clinical/post-call-modal";

const PURPOSES = [
  { value: "outreach_call", label: "Outreach Call" },
  { value: "outreach_returning_call", label: "Outreach Returning Call" },
  { value: "care_plan_review", label: "Care Plan Review" },
  { value: "rpm_check", label: "RPM Check" },
  { value: "patient_initiated", label: "Patient Initiated" },
  { value: "other", label: "Other" },
];

const PROGRAMS = [
  { value: "CCM", label: "CCM" },
  { value: "RPM", label: "RPM" },
  { value: "BHI", label: "BHI" },
  { value: "ACCESS", label: "ACCESS" },
  { value: "other", label: "Other" },
];

const OUTCOMES = [
  { value: "reached", label: "Reached" },
  { value: "callback_requested", label: "Callback Requested" },
  { value: "left_voicemail", label: "Left Voice Message" },
  { value: "unable_to_leave_message", label: "Unable to Leave Message" },
  { value: "phone_inactive", label: "Phone Inactive" },
  { value: "unable_to_reach", label: "Unable to Reach" },
  { value: "consented", label: "Patient Consented" },
  { value: "declined", label: "Patient Declined" },
  { value: "ineligible", label: "Patient Ineligible" },
];

const PROGRAM_TO_CALL_TYPE: Record<string, string> = {
  CCM: "ccm",
  RPM: "rpm",
  BHI: "bhi",
  ACCESS: "general",
  other: "general",
};

const OUTCOME_MAP: Record<string, string> = {
  reached: "reached",
  callback_requested: "callback_requested",
  left_voicemail: "voicemail",
  unable_to_leave_message: "no_answer",
  phone_inactive: "disconnected",
  unable_to_reach: "no_answer",
  consented: "reached",
  declined: "reached",
  ineligible: "reached",
};

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function PostCallLoggingForm() {
  const { activeCall, showPostCallForm, setShowPostCallForm, clearCall, makeCall } = useVoice();

  const [purpose, setPurpose] = useState(activeCall?.direction === "inbound" ? "patient_initiated" : "outreach_call");
  const [program, setProgram] = useState("CCM");
  const [outcome, setOutcome] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [createTimeLog, setCreateTimeLog] = useState(!!activeCall?.patientId);

  const [savedCallLogId, setSavedCallLogId] = useState<number | undefined>();

  const durationSeconds = useMemo(() => {
    if (!activeCall?.startTime) return 0;
    return Math.max(1, Math.round((Date.now() - activeCall.startTime.getTime()) / 1000));
  }, []);

  // Auto-advance to followup modal immediately when a known patient is on the call
  const [showFollowupModal, setShowFollowupModal] = useState(
    !!(activeCall?.patientId)
  );

  if (!showPostCallForm || !activeCall) return null;

  if (showFollowupModal && activeCall.patientId) {
    return (
      <PostCallModal
        open={showFollowupModal}
        onClose={() => {
          setShowFollowupModal(false);
          setShowPostCallForm(false);
          clearCall();
        }}
        patientId={activeCall.patientId}
        patientName={activeCall.patientName || "Patient"}
        phoneNumber={activeCall.toNumber || activeCall.fromNumber}
        patientPhoneId={activeCall.patientPhoneId}
        durationSeconds={durationSeconds}
        voiceCallLogId={savedCallLogId || activeCall.callLogId}
        callType={PROGRAM_TO_CALL_TYPE[program] || "general"}
        onFollowupScheduled={() => {
          setShowFollowupModal(false);
          setShowPostCallForm(false);
          clearCall();
        }}
        onCallNextNumber={(phone: PatientPhoneSuggestion) => {
          setShowFollowupModal(false);
          setShowPostCallForm(false);
          clearCall();
          const clinicId = activeCall.clinicId;
          if (clinicId) {
            makeCall({
              toNumber: phone.phoneNumber,
              patientId: activeCall.patientId,
              patientName: activeCall.patientName,
              patientPhoneId: phone.id,
              clinicId,
            });
          }
        }}
      />
    );
  }

  const handleSave = async () => {
    if (!outcome) {
      setError("Please select an outcome.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      let callLogId = activeCall.callLogId;

      if (activeCall.callLogId) {
        const res = await adminFetch(`/api/voice/call-log/${activeCall.callLogId}`, {
          method: "POST",
          body: JSON.stringify({
            callType: activeCall.direction === "inbound" ? "patient_callback" : "outreach",
            purpose,
            program,
            outcome,
            notes,
            durationSeconds,
            createTimeLog: createTimeLog && !!activeCall.patientId,
          }),
        });
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.message || "Failed to save call log");
        }
        const saved = await res.json();
        callLogId = saved.id || callLogId;
      }

      setSavedCallLogId(callLogId || undefined);

      if (activeCall.patientId) {
        setShowFollowupModal(true);
      } else {
        setShowPostCallForm(false);
        clearCall();
      }
    } catch (err: any) {
      setError(err.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleSkipLogging = () => {
    if (activeCall.patientId) {
      setShowFollowupModal(true);
    } else {
      setShowPostCallForm(false);
      clearCall();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 mb-1">Log Call</h2>
              <p className="text-sm text-gray-500">
                {activeCall.patientName || "Unknown"} &mdash;{" "}
                {activeCall.direction === "inbound" ? "Inbound Call" : "Outbound Call"}
              </p>
            </div>
            {durationSeconds > 0 && (
              <div className="text-right">
                <div className="text-xs text-gray-400 uppercase tracking-wide">Duration</div>
                <div className="text-lg font-semibold text-gray-800">{formatDuration(durationSeconds)}</div>
              </div>
            )}
          </div>

          {error && (
            <div className="mb-4 p-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded">
              {error}
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Purpose</label>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
              >
                {PURPOSES.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Program</label>
              <select
                value={program}
                onChange={(e) => setProgram(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
              >
                {PROGRAMS.map((p) => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Outcome *</label>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select outcome...</option>
                {OUTCOMES.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 resize-none"
                placeholder="Call details..."
              />
            </div>

            {activeCall.patientId && durationSeconds > 0 && (
              <div className="flex items-center gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                <input
                  type="checkbox"
                  id="create-time-log"
                  checked={createTimeLog}
                  onChange={(e) => setCreateTimeLog(e.target.checked)}
                  className="rounded border-gray-300 text-blue-600"
                />
                <label htmlFor="create-time-log" className="text-sm text-blue-800">
                  Add <span className="font-semibold">{formatDuration(durationSeconds)}</span> to patient time log ({program})
                </label>
              </div>
            )}

            {outcome === "consented" && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">
                Saving will update enrollment status to "Consented" and assign to Intake Specialist.
              </div>
            )}
            {outcome === "declined" && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-800">
                Saving will set patient status to Inactive (Declined) and cancel future call schedules.
              </div>
            )}
            {outcome === "ineligible" && (
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-sm text-orange-800">
                Saving will set patient status to Inactive (Ineligible) and remove from outreach worklist.
              </div>
            )}

            {activeCall.patientId && (
              <div className="flex items-center gap-1.5 p-2 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-700">
                <span className="font-medium">Next step:</span> After saving, you'll be required to schedule a follow-up.
              </div>
            )}
          </div>

          <div className="flex gap-3 mt-6">
            <button
              onClick={handleSkipLogging}
              className="flex-1 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-medium"
            >
              Skip Logging
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save & Schedule Follow-up"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
