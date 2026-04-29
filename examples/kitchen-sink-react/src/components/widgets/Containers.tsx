import { useState } from "react";

export function CardWidgetCard() {
  return (
    <div className="w-card">
      <h3>Card</h3>
      <p className="w-card-note">Header / body / footer slots.</p>
      <div className="w-container-card" style={{ maxWidth: 360 }}>
        <div className="w-container-card-header">Project status</div>
        <div className="w-container-card-body">
          <p style={{ margin: 0 }}>
            All systems operational. Last sync 2 minutes ago.
          </p>
        </div>
        <div className="w-container-card-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="w-btn w-btn--ghost">Dismiss</button>
          <button className="w-btn w-btn--primary">View</button>
        </div>
      </div>
    </div>
  );
}

export function AccordionCard() {
  const [open, setOpen] = useState<number | null>(0);
  const items = [
    { title: "What is @native-ui?", body: "An OS-flavored React component library for Tauri 2 that ships native window chrome, menus, tray, and theming." },
    { title: "Which platforms?", body: "macOS, Windows, and Linux (Adwaita scaffolded). Custom-chrome mode is the public path; native-chrome mode delegates to Tauri's defaults." },
    { title: "Can I use it without React?", body: "@native-ui/tauri ships framework-agnostic invoke() wrappers. The React adapter is optional but recommended." },
  ];
  return (
    <div className="w-card">
      <h3>Accordion</h3>
      <p className="w-card-note">Click a row to expand.</p>
      <div>
        {items.map((it, i) => {
          const expanded = open === i;
          return (
            <div className="w-accordion-item" key={i}>
              <button
                className="w-accordion-trigger"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : i)}
              >
                <span>{it.title}</span>
                <span className="w-accordion-arrow" aria-hidden="true">▶</span>
              </button>
              {expanded && <div className="w-accordion-content">{it.body}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TabsCard() {
  const [t, setT] = useState("overview");
  const tabs = [
    { id: "overview", label: "Overview", body: "Project overview, status at a glance." },
    { id: "activity", label: "Activity", body: "Recent commits, issues, deployments." },
    { id: "settings", label: "Settings", body: "Configuration and preferences." },
  ];
  return (
    <div className="w-card">
      <h3>Tabs</h3>
      <p className="w-card-note">Underlined tabs with selected indicator.</p>
      <div className="w-tabs">
        <div className="w-tabs-list" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              className="w-tab"
              aria-selected={t === tab.id}
              onClick={() => setT(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="w-tab-panel" role="tabpanel">
          {tabs.find((x) => x.id === t)?.body}
        </div>
      </div>
    </div>
  );
}

export function SegmentedCard() {
  const [view, setView] = useState("list");
  const [theme, setTheme] = useState("auto");
  return (
    <div className="w-card">
      <h3>Segmented control</h3>
      <p className="w-card-note">A pill of mutually-exclusive options.</p>
      <div className="w-card-row">
        <div className="w-segmented" role="group" aria-label="View mode">
          {["list", "grid", "table"].map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="w-segmented" role="group" aria-label="Theme">
          {["light", "auto", "dark"].map((v) => (
            <button
              key={v}
              aria-pressed={theme === v}
              onClick={() => setTheme(v)}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BreadcrumbsCard() {
  return (
    <div className="w-card">
      <h3>Breadcrumbs</h3>
      <p className="w-card-note">Navigation trail with the current page non-clickable.</p>
      <nav aria-label="Breadcrumb">
        <ol className="w-breadcrumbs" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          <li><a href="#">Home</a></li>
          <li aria-hidden="true">/</li>
          <li><a href="#">Settings</a></li>
          <li aria-hidden="true">/</li>
          <li><a href="#">Notifications</a></li>
          <li aria-hidden="true">/</li>
          <li><span aria-current="page">Email</span></li>
        </ol>
      </nav>
    </div>
  );
}

export function PaginationCard() {
  const [p, setP] = useState(3);
  const total = 8;
  return (
    <div className="w-card">
      <h3>Pagination</h3>
      <p className="w-card-note">Numbered pages with first/last/prev/next.</p>
      <div className="w-pagination">
        <button onClick={() => setP(1)} aria-label="First" disabled={p === 1}>«</button>
        <button onClick={() => setP(Math.max(1, p - 1))} aria-label="Previous" disabled={p === 1}>‹</button>
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            aria-current={p === n ? "page" : undefined}
            onClick={() => setP(n)}
          >
            {n}
          </button>
        ))}
        <button onClick={() => setP(Math.min(total, p + 1))} aria-label="Next" disabled={p === total}>›</button>
        <button onClick={() => setP(total)} aria-label="Last" disabled={p === total}>»</button>
      </div>
    </div>
  );
}
