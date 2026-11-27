import type { TranscriptLine } from "@/types/meeting";
import { formatTime } from "@/lib/utils";

export default function TranscriptCard({
  transcript,
}: {
  transcript: TranscriptLine[];
}) {
  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Live transcript</span>
        <span className="card-meta">{transcript.length} segments</span>
      </div>

      <div className="card-body transcript">
        {transcript.length === 0 ? (
          <div className="empty">
            Transcript segments will appear here after processing.
          </div>
        ) : (
          transcript.map((line, index) => (
            <div
              className="transcript-line"
              key={String(line.id ?? index)}
            >
              <div className="transcript-time">
                {formatTime(line.time)}
              </div>

              <div>
                <div className="speaker">{line.speaker}</div>
                <div className="transcript-text">{line.text}</div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
