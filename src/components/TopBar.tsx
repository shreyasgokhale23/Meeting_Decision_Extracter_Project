import type { MeetingStatus } from "@/types/meeting";

function getLabel(status: MeetingStatus) {
  switch (status) {
    case "created":
      return "Ready";
    case "processing":
      return "Processing";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    default:
      return "No meeting";
  }
}

export default function TopBar({
  status,
}: {
  status: MeetingStatus;
}) {
  const className =
    status === "processing"
      ? "status-processing"
      : status === "completed"
        ? "status-completed"
        : status === "failed"
          ? "status-failed"
          : "status-ready";

  return (
    <header className="topbar">
      <div>
        <div className="topbar-title">Meeting Decision Extractor</div>
        <div className="topbar-subtitle">
          Transcript, action items and decisions
        </div>
      </div>

      <div className={`status-pill ${className}`}>
        <span className="dot" />
        {getLabel(status)}
      </div>
    </header>
  );
}
