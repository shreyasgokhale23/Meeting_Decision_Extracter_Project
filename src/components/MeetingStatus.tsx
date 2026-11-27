import type { MeetingStatus } from "@/types/meeting";

const labels: Record<MeetingStatus, string> = {
  idle: "No meeting started",
  created: "Meeting created — ready for audio",
  processing: "AI pipeline is processing the meeting audio...",
  completed: "Processing completed successfully",
  failed: "Processing failed",
};

export default function MeetingStatus({
  status,
}: {
  status: MeetingStatus;
}) {
  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Meeting status</span>
        <span className="card-meta">Pipeline</span>
      </div>
      <div className="card-body">
        <div className={`status-pill status-${status === "idle" ? "ready" : status}`}>
          <span className="dot" />
          {labels[status]}
        </div>
      </div>
    </div>
  );
}
