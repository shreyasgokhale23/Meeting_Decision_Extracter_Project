import type { Decision } from "@/types/meeting";
import { formatTime } from "@/lib/utils";

export default function DecisionsCard({
  decisions,
}: {
  decisions: Decision[];
}) {
  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Decisions</span>
        <span className="card-meta">{decisions.length} found</span>
      </div>

      <div className="card-body">
        {decisions.length === 0 ? (
          <div className="empty">
            No decisions have been extracted yet.
          </div>
        ) : (
          decisions.map((decision, index) => (
            <div
              className="decision"
              key={String(decision.id ?? index)}
            >
              <div className="decision-title">
                ✓ {decision.decision}
              </div>
              <div className="decision-by">
                {decision.by}
                {decision.time
                  ? ` • ${formatTime(decision.time)}`
                  : ""}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
