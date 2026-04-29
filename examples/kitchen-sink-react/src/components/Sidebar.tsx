import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";
import { launchMiniApp, type MiniAppName } from "../apps/launcher";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

interface MiniAppItem {
  name: MiniAppName;
  label: string;
  status: "real" | "todo";
}

const PRIMARY: NavItem[] = [
  { to: "/", label: "Home", end: true, icon: <HomeIcon /> },
  { to: "/theme", label: "Theme", icon: <SunIcon /> },
  { to: "/chrome", label: "Chrome modes", icon: <WindowIcon /> },
  { to: "/tray", label: "System tray", icon: <TrayIcon /> },
];

const PRIMITIVES: NavItem[] = [
  { to: "/primitives/icons", label: "Icons", icon: <SquareStackIcon /> },
  { to: "/primitives/inputs", label: "Inputs & Editing", icon: <SquareStackIcon /> },
  { to: "/primitives/display", label: "Display & Status", icon: <SquareStackIcon /> },
  { to: "/primitives/containers", label: "Containers & Navigation", icon: <SquareStackIcon /> },
];

const MINI_APPS: MiniAppItem[] = [
  { name: "notes", label: "Notes", status: "real" },
  { name: "calendar", label: "Calendar", status: "todo" },
  { name: "calculator", label: "Calculator", status: "todo" },
  { name: "contacts", label: "Contacts", status: "todo" },
  { name: "music", label: "Music", status: "todo" },
];

export function Sidebar() {
  return (
    <aside className="app-sidebar" aria-label="Primary navigation">
      <h3 className="app-sidebar-section">Plugin Surface</h3>
      <ul className="app-sidebar-list">
        {PRIMARY.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className="app-sidebar-link"
            >
              <span className="app-sidebar-link-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>

      <h3 className="app-sidebar-section">Primitives</h3>
      <ul className="app-sidebar-list">
        {PRIMITIVES.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to} className="app-sidebar-link">
              <span className="app-sidebar-link-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>

      <h3 className="app-sidebar-section">Mini Apps</h3>
      <ul className="app-sidebar-list">
        {MINI_APPS.map((item) => (
          <li key={item.name}>
            <button
              type="button"
              className="app-sidebar-link app-sidebar-launcher"
              onClick={() => void launchMiniApp(item.name)}
            >
              <span
                className={`app-sidebar-dot app-sidebar-dot--${item.status}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              {item.status === "todo" && (
                <span className="app-sidebar-tag">TODO</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function HomeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path
        d="M2 7L8 2L14 7V13a1 1 0 01-1 1H10v-4H6v4H3a1 1 0 01-1-1V7z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M8 1.5v1.5M8 13v1.5M14.5 8H13M3 8H1.5M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1M12.5 12.5l-1.1-1.1M4.6 4.6L3.5 3.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function WindowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect
        x="1.5"
        y="2.5"
        width="13"
        height="11"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path d="M1.5 6h13" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function TrayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path
        d="M2 10l1.5-5.5A1 1 0 014.5 4h7a1 1 0 011 0.5L14 10"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path
        d="M2 10h12v2.5a1 1 0 01-1 1H3a1 1 0 01-1-1V10z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SquareStackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <rect
        x="2"
        y="4.5"
        width="9"
        height="9"
        rx="1.2"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5 4.5V3.5a1 1 0 011-1h7a1 1 0 011 1v7a1 1 0 01-1 1h-1"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}
