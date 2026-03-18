/**
 * AudioSettings — Microphone/speaker device selection and test.
 */

import { useState, useEffect, useRef } from "react";

export function AudioSettings({ onClose }: { onClose: () => void }) {
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedInput, setSelectedInput] = useState("");
  const [selectedOutput, setSelectedOutput] = useState("");
  const [testStatus, setTestStatus] = useState<"idle" | "testing" | "success" | "error">("idle");
  const [micPermission, setMicPermission] = useState<"prompt" | "granted" | "denied">("prompt");
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    loadDevices();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  async function loadDevices() {
    try {
      // Request permission first
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setMicPermission("granted");

      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter(d => d.kind === "audioinput"));
      setAudioOutputs(devices.filter(d => d.kind === "audiooutput"));

      // Stop the test stream
      stream.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    } catch (err: any) {
      if (err.name === "NotAllowedError") {
        setMicPermission("denied");
      }
      console.error("[AudioSettings] Failed to enumerate devices:", err);
    }
  }

  async function testAudio() {
    setTestStatus("testing");
    try {
      const constraints: MediaStreamConstraints = {
        audio: selectedInput ? { deviceId: { exact: selectedInput } } : true,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);

      // Quick test: check we get audio tracks
      const tracks = stream.getAudioTracks();
      if (tracks.length > 0) {
        setTestStatus("success");
      } else {
        setTestStatus("error");
      }

      // Clean up after 2 seconds
      setTimeout(() => {
        stream.getTracks().forEach(t => t.stop());
        setTestStatus("idle");
      }, 2000);
    } catch {
      setTestStatus("error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 p-6">
        <h2 className="text-lg font-bold text-gray-900 mb-4">Audio Settings</h2>

        {micPermission === "denied" && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
            <strong>Microphone access denied.</strong> Please enable microphone permissions in your browser settings
            (click the lock/settings icon in your address bar) and reload the page.
          </div>
        )}

        {micPermission === "granted" && (
          <div className="space-y-4">
            {/* Input device */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Microphone</label>
              <select
                value={selectedInput}
                onChange={(e) => setSelectedInput(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              >
                <option value="">System Default</option>
                {audioInputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microphone ${d.deviceId.slice(0, 8)}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Output device */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Speaker / Headset</label>
              <select
                value={selectedOutput}
                onChange={(e) => setSelectedOutput(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              >
                <option value="">System Default</option>
                {audioOutputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Speaker ${d.deviceId.slice(0, 8)}`}
                  </option>
                ))}
              </select>
            </div>

            {/* Test button */}
            <button
              onClick={testAudio}
              disabled={testStatus === "testing"}
              className="w-full py-2 border border-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
            >
              {testStatus === "testing" ? "Testing..." :
               testStatus === "success" ? "Audio Works!" :
               testStatus === "error" ? "Test Failed — Try Again" :
               "Test Audio"}
            </button>
          </div>
        )}

        <div className="mt-6 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
