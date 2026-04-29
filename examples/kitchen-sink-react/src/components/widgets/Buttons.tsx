import type { ReactNode } from "react";

export function ButtonsCard() {
  return (
    <div className="w-card">
      <h3>Button</h3>
      <p className="w-card-note">
        Four variants: primary (accent), secondary (bordered), ghost
        (transparent), destructive (red). Padding and corner radius adapt
        per platform via <code>data-platform</code>.
      </p>
      <div className="w-card-row">
        <button className="w-btn w-btn--primary">Save</button>
        <button className="w-btn w-btn--secondary">Cancel</button>
        <button className="w-btn w-btn--ghost">Skip</button>
        <button className="w-btn w-btn--destructive">Delete</button>
        <button className="w-btn w-btn--secondary" disabled>
          Disabled
        </button>
      </div>
      <PlatformGrid>
        {(p) => (
          <>
            <button className="w-btn w-btn--primary">Primary</button>
            <button className="w-btn w-btn--secondary">{p}</button>
          </>
        )}
      </PlatformGrid>
    </div>
  );
}

export function IconButtonCard() {
  return (
    <div className="w-card">
      <h3>Icon button</h3>
      <p className="w-card-note">
        Square 32×32 — useful for toolbars and inline actions.
      </p>
      <div className="w-card-row">
        <button className="w-btn w-btn--secondary w-btn--icon" aria-label="Search">
          {searchIcon}
        </button>
        <button className="w-btn w-btn--ghost w-btn--icon" aria-label="More">
          ⋯
        </button>
        <button className="w-btn w-btn--primary w-btn--icon" aria-label="Add">
          ＋
        </button>
        <button
          className="w-btn w-btn--destructive w-btn--icon"
          aria-label="Delete"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

export function PlatformGrid({
  children,
}: {
  children: (platform: "windows" | "macos" | "linux") => ReactNode;
}) {
  const platforms: ("windows" | "macos" | "linux")[] = ["windows", "macos", "linux"];
  return (
    <div className="w-card-grid">
      {platforms.map((p) => (
        <div key={p} className="w-platform-cell" data-platform={p}>
          <span className="w-platform-label">{p}</span>
          {children(p)}
        </div>
      ))}
    </div>
  );
}

const searchIcon = (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.4" />
    <line x1="9.5" y1="9.5" x2="13" y2="13" stroke="currentColor" strokeWidth="1.4" />
  </svg>
);
