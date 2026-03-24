/**
 * PostCallLoggingForm — Inline form shown after a call ends.
 *
 * Pre-fills call metadata and lets the specialist log outcome, notes,
 * schedule follow-up attempts, and automatically create a time log entry.
 */

import { useState, useMemo } from "react";
import { useVoice } from "./VoiceProvider";
import { adminFetch } from "../../lib/admin-auth";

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

const UNSUCCESSFUL_OUTCOMES = [
  "callback_requested", "left_voicemail", "unable_to_leave_message",
  "phone_inactive", "unable_to_reach",
];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function PostCallLoggingForm() {
  const { activeCall, showPostCallForm, setShowPostCallForm, clearCall } = useVoice();

  const [purpose, setPurpose] = useState(activeCall?.direction === "inbound" ? "patient_initiated" : "outreach_call");
  const [program, setProgram] = useState("CCM");
  const [outcome, setOutcome] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [createTimeLog, setCreateTimeLog] = useState(!!activeCall?.patientId);

  // Schedule next call state
  const [scheduleNext, setScheduleNext] = useState(false);
  const [nextDate, setNextDate] = useState("");
  const [nextTime, setNextTime] = useState("");

  // Capture duration once at form open — must be before any early return (Rules of Hooks)
  const durationSeconds = useMemo(() => {
    if (!activeCall?.startTime) return 0;
    return Math.max(1, Math.round((Date.now() - activeCall.startTime.getTime()) / 1000));
  }, []);

  if (!showPostCallForm || !activeCall) return null;

  const isUnsuccessful = UNSUCCESSFUL_OUTCOMES.includes(outcome);

  const handleSave = async () => {
    if (!outcome) {
      setError("Please select an outcome.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      // Update call log + optionally create time log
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
      }

      // Schedule next call if requested
      if (scheduleNext && nextDate && activeCall.patientId && activeCall.clinicId) {
        await adminFetch("/api/voice/schedules", {
          method: "POST",
          body: JSON.stringify({
            patientId: activeCall.patientId,
            clinicId: activeCall.clinicId,
            scheduledDate: nextDate,
            scheduledTime: nextTime || null,
          }),
        });
      }

      setShowPostCallForm(false);
      clearCall();
    } catch (err: any) {
      setError(err.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = () => {
    setShowPostCallForm(false);
    clearCall();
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
            {/* Purpose */}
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

            {/* Program */}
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

            {/* Outcome */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Outcome *</label>
              <select
                value={outcome}
                onChange={(e) => {
                  setOutcome(e.target.value);
                  setScheduleNext(UNSUCCESSFUL_OUTCOMES.includes(e.target.value));
                }}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select outcome...</option>
                {OUTCOMES.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>

            {/* Notes */}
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

            {/* Time log checkbox */}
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

            {/* Schedule Next Call (visible if unsuccessful) */}
            {isUnsuccessful && (
              <div className="bg-gray-50 rounded-lg p-3 space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="schedule-next"
                    checked={scheduleNext}
                    onChange={(e) => setScheduleNext(e.target.checked)}
                    className="rounded border-gray-300"
                  />
                  <label htmlFor="schedule-next" className="text-sm font-medium text-gray-700">
                    Schedule Follow-Up Call
                  </label>
                </div>

                {scheduleNext && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Date</label>
                      <input
                        type="date"
                        value={nextDate}
                        onChange={(e) => setNextDate(e.target.value)}
                        className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Time (approx)</label>
                      <input
                        type="time"
                        value={nextTime}
                        onChange={(e) => setNextTime(e.target.value)}
                        className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Workflow triggers */}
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
          </div>

          {/* Actions */}
          <div className="flex gap-3 mt-6">
            <button
              onClick={handleSkip}
              className="flex-1 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-medium"
            >
              Skip
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Call Log"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
