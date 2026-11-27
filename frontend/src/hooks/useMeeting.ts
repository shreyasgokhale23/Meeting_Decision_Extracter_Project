"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type {
  ActionItem,
  Decision,
  Meeting,
  MeetingStatus,
  TranscriptLine,
  WebSocketEvent,
} from "@/types/meeting";

import {
  createMeeting,
  fetchActions,
  fetchDecisions,
  fetchMeeting,
  fetchMeetingResult,
  fetchMeetings,
  fetchTranscript,
  updateActionStatus,
  uploadMeetingAudio,
} from "@/lib/api";

import { useWebSocket } from "./useWebSocket";

export function useMeeting() {
  const [meeting, setMeeting] = useState<Meeting | null>(null);
  const [recentMeetings, setRecentMeetings] = useState<Meeting[]>([]);
  const [meetingId, setMeetingId] = useState<string>("");
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [status, setStatus] = useState<MeetingStatus>("idle");
  const [error, setError] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loadingResult, setLoadingResult] = useState(false);

  const mountedRef = useRef(true);
  const pollingRef = useRef<number | null>(null);
  const meetingIdRef = useRef("");

  const stopPolling = useCallback(() => {
    if (pollingRef.current !== null) {
      window.clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  useEffect(() => {
    void fetchMeetings().then(setRecentMeetings).catch(() => {});
  }, []);

  const loadMeetingData = useCallback(async (id: string) => {
    setLoadingResult(true);

    try {
      // Fetch each resource independently so one transient endpoint error
      // cannot incorrectly turn an already-completed meeting into FAILED.
      const result = await fetchMeetingResult(id);
      const [meetingResult, transcriptResult, actionResult, decisionResult] =
        await Promise.allSettled([
          fetchMeeting(id),
          fetchTranscript(id),
          fetchActions(id),
          fetchDecisions(id),
        ]);

      if (!mountedRef.current) return;

      if (meetingResult.status === "fulfilled") {
        setMeeting(meetingResult.value);
      }

      if (transcriptResult.status === "fulfilled") {
        setTranscript(transcriptResult.value);
      }

      if (actionResult.status === "fulfilled") {
        setActions(actionResult.value);
      }

      if (decisionResult.status === "fulfilled") {
        setDecisions(decisionResult.value);
      }

      // The result endpoint is the source of truth for processing status.
      const normalized = String(result?.status ?? "").toLowerCase();
      if (normalized === "failed") {
        throw new Error(result?.error ?? "Meeting processing failed.");
      }

      // If the result says completed, don't fail merely because one display
      // endpoint was temporarily unavailable. The UI can be refreshed again.
      return result;
    } finally {
      if (mountedRef.current) {
        setLoadingResult(false);
      }
    }
  }, []);

  const finishProcessing = useCallback(
    async (id: string) => {
      stopPolling();

      if (!mountedRef.current || meetingIdRef.current !== id) return;

      try {
        const result = await loadMeetingData(id);

        if (!mountedRef.current || meetingIdRef.current !== id) return;

        if (String(result?.status ?? "").toLowerCase() === "failed") {
          setStatus("failed");
          setError(result?.error ?? "Meeting processing failed.");
          return;
        }

        setError("");
        setStatus("completed");
      } catch (err) {
        if (!mountedRef.current || meetingIdRef.current !== id) return;
        setStatus("failed");
        setError(
          err instanceof Error
            ? err.message
            : "Meeting processing failed."
        );
      }
    },
    [loadMeetingData, stopPolling]
  );

  const startPolling = useCallback(
    (id: string) => {
      stopPolling();

      const checkStatus = async () => {
        try {
          const result = await fetchMeetingResult(id);
          if (!mountedRef.current || meetingIdRef.current !== id) return;

          const normalized = String(result?.status ?? "").toLowerCase();

          if (normalized === "completed") {
            await finishProcessing(id);
            return;
          }

          if (normalized === "failed") {
            stopPolling();
            setStatus("failed");
            setError(result?.error ?? "Meeting processing failed.");
          }
        } catch {
          // Keep polling. The backend may still be processing the meeting.
        }
      };

      // Check once immediately, then continue every 2.5 seconds.
      void checkStatus();
      pollingRef.current = window.setInterval(() => {
        void checkStatus();
      }, 2500);
    },
    [finishProcessing, stopPolling]
  );

  const handleSocketEvent = useCallback(
    (event: WebSocketEvent) => {
      const eventMeetingId = String(
        event.data?.meeting_id ?? meetingIdRef.current ?? ""
      );

      switch (event.event) {
        case "meeting_processing_started":
          if (!eventMeetingId || eventMeetingId === meetingIdRef.current) {
            setStatus("processing");
          }
          break;

        case "meeting_processing_completed":
          if (eventMeetingId) {
            void finishProcessing(eventMeetingId);
          }
          break;

        case "meeting_processing_failed":
          if (!eventMeetingId || eventMeetingId === meetingIdRef.current) {
            stopPolling();
            setStatus("failed");
            setError(
              event.message ??
                event.data?.error ??
                "Meeting processing failed."
            );
          }
          break;

        case "transcript_processed": {
          const item = event.data;
          if (!item) break;

          const line: TranscriptLine = {
            id: item.id ?? item._id ?? `${Date.now()}-${Math.random()}`,
            time:
              item.timestamp ??
              item.time ??
              item.start_time ??
              "",
            speaker:
              item.speaker ??
              item.speaker_id ??
              "Unknown",
            speakerId: item.speaker_id,
            text: item.text ?? "",
          };

          setTranscript((current) => {
            const exists = current.some((row) => row.id === line.id);
            return exists ? current : [...current, line];
          });
          break;
        }

        default:
          break;
      }
    },
    [finishProcessing, stopPolling]
  );

  useWebSocket({
    meetingId: meetingId || undefined,
    onEvent: handleSocketEvent,
    onError: () => {
      // REST polling remains active as the fallback when WebSocket is unavailable.
    },
  });

  const startMeeting = useCallback(async () => {
    stopPolling();
    setError("");
    setTranscript([]);
    setActions([]);
    setDecisions([]);
    setSelectedFile(null);
    setStatus("created");

    try {
      const created = await createMeeting();

      if (!mountedRef.current) return null;

      setMeeting(created);
      const id = created.meeting_id || created.id;
      setRecentMeetings((items) => [created, ...items.filter((item) => (item.meeting_id || item.id) !== id)]);
      setMeetingId(id);
      meetingIdRef.current = id;

      return created;
    } catch (err) {
      setStatus("failed");
      const message =
        err instanceof Error ? err.message : "Could not create meeting.";
      setError(message);
      throw err;
    }
  }, [stopPolling]);

  const selectFile = useCallback((file: File | null) => {
    setError("");

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith(".wav")) {
      setError("Please select a WAV audio file.");
      setSelectedFile(null);
      return;
    }

    setSelectedFile(file);
  }, []);

  const uploadAudio = useCallback(async () => {
    if (!selectedFile) {
      throw new Error("Please select a WAV file first.");
    }

    setError("");
    setUploading(true);
    setStatus("processing");

    try {
      let id = meetingIdRef.current || meetingId;
      if (!id) {
        const created = await createMeeting();
        id = created.meeting_id || created.id;
        if (!id) throw new Error("The API created a meeting without returning its meeting ID.");
        setMeeting(created);
        setMeetingId(id);
        meetingIdRef.current = id;
      }

      // Do not rely on a short timeout. Whisper + diarization can take much
      // longer than the upload request, so keep checking until completion.
      startPolling(id);
      await uploadMeetingAudio(id, selectedFile);
    } catch (err) {
      stopPolling();
      setStatus("failed");
      const message =
        err instanceof Error ? err.message : "Audio upload failed.";
      setError(message);
      throw err;
    } finally {
      if (mountedRef.current) {
        setUploading(false);
      }
    }
  }, [meetingId, selectedFile, startPolling, stopPolling]);

  const refresh = useCallback(async () => {
    const id = meetingIdRef.current || meetingId;
    if (!id) return;

    try {
      const result = await fetchMeetingResult(id);
      if (!mountedRef.current) return;

      const normalized = String(result?.status ?? "").toLowerCase();

      if (normalized === "completed") {
        await finishProcessing(id);
      } else if (
        normalized === "processing" ||
        normalized === "started"
      ) {
        setStatus("processing");
        startPolling(id);
      } else if (normalized === "failed") {
        stopPolling();
        setStatus("failed");
        setError(result?.error ?? "Meeting processing failed.");
      } else {
        await loadMeetingData(id);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Refresh failed.";
      setError(message);
    }
  }, [finishProcessing, loadMeetingData, meetingId, startPolling, stopPolling]);

  const openMeeting = useCallback(async (id: string) => {
    stopPolling();
    meetingIdRef.current = id;
    setMeetingId(id);
    setSelectedFile(null);
    setError("");
    setTranscript([]);
    setActions([]);
    setDecisions([]);
    const cached = recentMeetings.find((item) => (item.meeting_id || item.id) === id);
    if (cached) setMeeting(cached);
    await refresh();
  }, [recentMeetings, refresh, stopPolling]);

  const toggleAction = useCallback(
    async (actionId: string | number) => {
      const current = actions.find(
        (action) => String(action.id) === String(actionId)
      );

      if (!current || !meetingId) return;

      const nextStatus: ActionItem["status"] =
        current.status === "Completed" ? "Pending" : "Completed";

      setActions((items) =>
        items.map((item) =>
          String(item.id) === String(actionId)
            ? { ...item, status: nextStatus }
            : item
        )
      );

      try {
        await updateActionStatus(meetingId, actionId, nextStatus);
      } catch (err) {
        setActions((items) =>
          items.map((item) =>
            String(item.id) === String(actionId)
              ? { ...item, status: current.status }
              : item
          )
        );

        const message =
          err instanceof Error
            ? err.message
            : "Could not update action status.";
        setError(message);
      }
    },
    [actions, meetingId]
  );

  const reset = useCallback(() => {
    stopPolling();
    meetingIdRef.current = "";
    setMeeting(null);
    setMeetingId("");
    setTranscript([]);
    setActions([]);
    setDecisions([]);
    setStatus("idle");
    setError("");
    setSelectedFile(null);
    setUploading(false);
  }, [stopPolling]);

  return {
    meeting,
    recentMeetings,
    meetingId,
    transcript,
    actions,
    decisions,
    status,
    error,
    selectedFile,
    uploading,
    loadingResult,
    startMeeting,
    selectFile,
    uploadAudio,
    refresh,
    openMeeting,
    toggleAction,
    reset,
  };
}
