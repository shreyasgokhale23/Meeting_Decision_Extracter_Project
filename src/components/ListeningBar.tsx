import type { MeetingStatus } from "@/types/meeting";

export default function ListeningBar({
  status,
}: {
  status: MeetingStatus;
}) {
  const text =
    status === "processing"
      ? "AI pipeline is processing audio"
      : status === "completed"
        ? "Meeting processing completed"
        : status === "created"
          ? "Meeting is ready for audio"
          : status === "failed"
            ? "Processing failed"
            : "Create a meeting to begin";

  return (
    <div className="card">
      <div className="card-body">
        <div className="status-pill status-ready">
          <span className="dot" />
          {text}
        </div>
      </div>
    </div>
  );
}
