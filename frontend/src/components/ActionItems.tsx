import type { ActionItem } from "@/types/meeting";

export default function ActionItems({
  actions,
  onToggle,
}: {
  actions: ActionItem[];
  onToggle: (id: string | number) => void;
}) {
  return (
    <div className="card">
      <div className="card-header">
        <span className="card-title">Action items</span>
        <span className="card-meta">{actions.length} found</span>
      </div>

      <div className="card-body">
        {actions.length === 0 ? (
          <div className="empty">
            No action items have been extracted yet.
          </div>
        ) : (
          <div className="item-list">
            {actions.map((item) => (
              <div className="item" key={String(item.id)}>
                <div className="item-title">{item.action}</div>

                <div className="item-details">
                  <span className="tag person">
                    Person: {item.owner}
                  </span>
                  {item.deadline && (
                    <span className="tag deadline">
                      Due: {item.deadline}
                    </span>
                  )}
                </div>

                <select
                  className="status-select"
                  value={item.status}
                  onChange={() => onToggle(item.id)}
                >
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
