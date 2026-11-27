export default function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">M</div>
        <div>
          <div className="brand-title">MeetingLens</div>
          <div className="brand-subtitle">AI meeting intelligence</div>
        </div>
      </div>

      <div className="nav-label">Workspace</div>

      <div className="nav-item active">
        <span>▣</span>
        <span>Dashboard</span>
      </div>

      <div className="nav-item">
        <span>◷</span>
        <span>Meetings</span>
      </div>

      <div className="nav-item">
        <span>✓</span>
        <span>Action Items</span>
      </div>

      <div className="nav-item">
        <span>◆</span>
        <span>Decisions</span>
      </div>

      <div className="sidebar-footer">
        <strong>Demo mode</strong>
        <br />
        Audio is processed by the existing Diart + Whisper + NLP pipeline.
      </div>
    </aside>
  );
}
