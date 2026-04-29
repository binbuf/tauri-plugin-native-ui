import { useState } from "react";
import {
  Button,
  Tooltip,
  TooltipTrigger,
} from "react-aria-components";

export function AlertCard() {
  return (
    <div className="w-card">
      <h3>Alert / banner</h3>
      <p className="w-card-note">Info, success, warning, danger.</p>
      <div className="w-card-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
        <div className="w-alert">
          <div>
            <h4>Heads up</h4>
            <p>Your settings have unsaved changes.</p>
          </div>
        </div>
        <div className="w-alert w-alert--success">
          <div>
            <h4>Saved</h4>
            <p>Changes synced to the cloud at 14:02.</p>
          </div>
        </div>
        <div className="w-alert w-alert--warning">
          <div>
            <h4>Storage running low</h4>
            <p>You have 1.2 GB remaining.</p>
          </div>
        </div>
        <div className="w-alert w-alert--danger">
          <div>
            <h4>Update failed</h4>
            <p>Could not reach update server (timeout).</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ToastCard() {
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const push = (msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x, { id, msg }]);
    setTimeout(
      () => setToasts((x) => x.filter((t) => t.id !== id)),
      3000,
    );
  };
  return (
    <div className="w-card">
      <h3>Toast / snackbar</h3>
      <p className="w-card-note">
        Transient pop-up notifications. Auto-dismiss after 3s.
      </p>
      <div className="w-card-row">
        <button
          className="w-btn w-btn--primary"
          onClick={() => push("File saved")}
        >
          Show toast
        </button>
        <button
          className="w-btn w-btn--secondary"
          onClick={() => push("Synced 12 records")}
        >
          Another
        </button>
      </div>
      <div className="w-toast-stack">
        {toasts.map((t) => (
          <div key={t.id} className="w-toast" role="status">
            <span style={{ flex: 1 }}>{t.msg}</span>
            <button
              onClick={() =>
                setToasts((x) => x.filter((y) => y.id !== t.id))
              }
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TooltipCard() {
  return (
    <div className="w-card">
      <h3>Tooltip</h3>
      <p className="w-card-note">
        Hover or focus the trigger to see the tooltip — react-aria handles
        delay and positioning.
      </p>
      <div className="w-card-row">
        <TooltipTrigger delay={300}>
          <Button className="w-btn w-btn--secondary">Hover me</Button>
          <Tooltip className="w-tooltip">Press ⌘S to save</Tooltip>
        </TooltipTrigger>
        <TooltipTrigger delay={300}>
          <Button className="w-btn w-btn--ghost w-btn--icon" aria-label="Help">
            ?
          </Button>
          <Tooltip className="w-tooltip">
            Tooltips position automatically and dodge viewport edges.
          </Tooltip>
        </TooltipTrigger>
      </div>
    </div>
  );
}

export function EmptyStateCard() {
  return (
    <div className="w-card">
      <h3>Empty state</h3>
      <p className="w-card-note">Used when there's nothing to show yet.</p>
      <div className="w-empty">
        <div className="w-empty-icon" aria-hidden="true">📭</div>
        <strong>No messages</strong>
        <span>You're all caught up. New mail will appear here.</span>
        <button className="w-btn w-btn--primary">Compose</button>
      </div>
    </div>
  );
}
