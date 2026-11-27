"use client";

import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import AudioUpload from "./AudioUpload";
import ListeningBar from "./ListeningBar";
import MeetingStatus from "./MeetingStatus";
import TranscriptCard from "./TranscriptCard";
import ActionItems from "./ActionItems";
import DecisionsCard from "./DecisionsCard";
import { useMeeting } from "@/hooks/useMeeting";

export default function Dashboard() {
  const {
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
  } = useMeeting();

  const handleNewMeeting = async () => {
    try {
      await startMeeting();
    } catch {
      // useMeeting exposes the error state
    }
  };

  const handleUpload = async () => {
    try {
      await uploadAudio();
    } catch {
      // useMeeting exposes the error state
    }
  };

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main">
        <TopBar status={status} />

        <div className="content">
          <div className="hero">
            <div>
              <h1>Meeting dashboard</h1>
              <p>
                Turn a recorded meeting into a structured transcript,
                action items and decisions.
              </p>
            </div>

            <div className="button-row">
              {recentMeetings.length > 0 && (
                <select
                  className="status-select"
                  aria-label="Open a recent meeting"
                  value={meetingId}
                  onChange={(event) => void openMeeting(event.target.value)}
                >
                  <option value="">Recent meetings</option>
                  {recentMeetings.map((item) => {
                    const id = item.meeting_id || item.id;
                    return <option key={id} value={id}>{item.title || id}</option>;
                  })}
                </select>
              )}
              <button
                className="btn btn-primary"
                type="button"
                onClick={handleNewMeeting}
                disabled={uploading}
              >
                + New Meeting
              </button>

              {meetingId && (
                <button
                  className="btn"
                  type="button"
                  onClick={() => void refresh()}
                  disabled={loadingResult}
                >
                  {loadingResult ? "Refreshing..." : "Refresh results"}
                </button>
              )}

              {meetingId && (
                <button
                  className="btn btn-danger"
                  type="button"
                  onClick={reset}
                  disabled={uploading}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="stats">
            <div className="stat">
              <div className="stat-value">{transcript.length}</div>
              <div className="stat-label">Transcript segments</div>
            </div>

            <div className="stat">
              <div className="stat-value">{actions.length}</div>
              <div className="stat-label">Action items</div>
            </div>

            <div className="stat">
              <div className="stat-value">{decisions.length}</div>
              <div className="stat-label">Decisions</div>
            </div>
          </div>

          {error && <div className="error-box">{error}</div>}

          <div className="grid">
            <div>
              <AudioUpload
                meetingId={meetingId}
                file={selectedFile}
                uploading={uploading}
                disabled={status === "processing"}
                onSelect={selectFile}
                onUpload={handleUpload}
                onNewMeeting={handleNewMeeting}
              />

              <ListeningBar status={status} />

              <TranscriptCard transcript={transcript} />
            </div>

            <div>
              <MeetingStatus status={status} />

              <ActionItems
                actions={actions}
                onToggle={toggleAction}
              />

              <DecisionsCard decisions={decisions} />

              {loadingResult && (
                <div className="processing-box">
                  Refreshing the latest meeting result...
                </div>
              )}

              {meeting?.title && (
                <div className="card">
                  <div className="card-header">
                    <span className="card-title">Meeting</span>
                  </div>
                  <div className="card-body">
                    <strong>{meeting.title}</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
