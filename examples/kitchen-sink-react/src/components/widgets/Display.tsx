import { useState } from "react";

export function BadgeCard() {
  return (
    <div className="w-card">
      <h3>Badge</h3>
      <p className="w-card-note">
        Status pills using the system accent and Adwaita semantic colors.
      </p>
      <div className="w-card-row">
        <span className="w-badge">12</span>
        <span className="w-badge">New</span>
        <span className="w-badge w-badge--neutral">Draft</span>
        <span className="w-badge w-badge--success">Synced</span>
        <span className="w-badge w-badge--warning">Pending</span>
        <span className="w-badge w-badge--danger">Failed</span>
      </div>
    </div>
  );
}

export function TagCard() {
  const [tags, setTags] = useState(["urgent", "design", "v1.0", "rust"]);
  return (
    <div className="w-card">
      <h3>Tag / chip (removable)</h3>
      <p className="w-card-note">Click ✕ to remove.</p>
      <div className="w-card-row">
        {tags.map((t) => (
          <span key={t} className="w-tag">
            {t}
            <button
              aria-label={`Remove ${t}`}
              onClick={() => setTags((x) => x.filter((y) => y !== t))}
            >
              ✕
            </button>
          </span>
        ))}
        {tags.length === 0 && (
          <button
            className="w-btn w-btn--ghost"
            onClick={() => setTags(["urgent", "design", "v1.0", "rust"])}
          >
            Reset tags
          </button>
        )}
      </div>
    </div>
  );
}

export function AvatarCard() {
  return (
    <div className="w-card">
      <h3>Avatar</h3>
      <p className="w-card-note">
        Initials fallback, optional online status dot, two sizes.
      </p>
      <div className="w-card-row">
        <span className="w-avatar">DG</span>
        <span className="w-avatar">
          AK
          <span className="w-avatar-status" aria-label="online" />
        </span>
        <span className="w-avatar w-avatar--lg">MX</span>
        <span className="w-avatar w-avatar--lg" style={{ background: "#9141ac" }}>
          JS
        </span>
      </div>
    </div>
  );
}

export function ProgressCard() {
  const [p, setP] = useState(40);
  return (
    <div className="w-card">
      <h3>Progress</h3>
      <p className="w-card-note">Determinate (drag the slider) and indeterminate.</p>
      <div className="w-card-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 12 }}>
        <div className="w-progress" aria-label="Upload progress" aria-valuenow={p}>
          <div style={{ width: `${p}%` }} />
        </div>
        <input
          className="w-slider"
          type="range"
          min={0}
          max={100}
          value={p}
          onChange={(e) => setP(parseInt(e.target.value, 10))}
        />
        <div className="w-progress w-progress--indeterminate" aria-label="Loading…">
          <div />
        </div>
      </div>
    </div>
  );
}

export function SpinnerCard() {
  return (
    <div className="w-card">
      <h3>Spinner</h3>
      <p className="w-card-note">Two sizes; uses the OS accent.</p>
      <div className="w-card-row">
        <span className="w-spinner" aria-label="Loading" />
        <span className="w-spinner w-spinner--lg" aria-label="Loading" />
      </div>
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="w-card">
      <h3>Skeleton</h3>
      <p className="w-card-note">Content-shape placeholders that shimmer.</p>
      <div className="w-card-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
        <span className="w-skeleton" style={{ width: 220, height: 14 }} />
        <span className="w-skeleton" style={{ width: 320, height: 14 }} />
        <span className="w-skeleton" style={{ width: 180, height: 14 }} />
      </div>
    </div>
  );
}
