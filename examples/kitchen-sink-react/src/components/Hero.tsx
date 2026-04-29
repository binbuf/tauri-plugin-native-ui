import { GapCard } from "./GapCard";

export function Hero() {
  return (
    <section className="home-hero" aria-labelledby="home-hero-lede">
      <p id="home-hero-lede" className="home-hero__lede">
        <strong>Tauri gives you a window.</strong> @native-ui gives you the
        OS-flavored chrome around it — and the theme, menu, and tray
        plumbing that ties it back to your React tree.
      </p>
      <div className="home-hero__cards">
        <GapCard
          to="/chrome"
          linkLabel="See chrome modes"
          icon={<WindowIcon />}
          title="Native window chrome"
          body="Tauri's window stops at the frame. We add traffic lights on macOS, the Win 11 caption hit-test for snap-layouts, and a custom HTML titlebar when you want one."
        />
        <GapCard
          to="/tray"
          linkLabel="See system tray"
          icon={<MenuTrayIcon />}
          title="Declarative menus & tray"
          body="Tauri exposes imperative menu/tray APIs. We diff a schema and apply minimal mutations — your File menu and tray icon stay in sync with React state without flicker."
        />
        <GapCard
          to="/theme"
          linkLabel="See theme"
          icon={<ThemeIcon />}
          title="Live OS theme"
          body="Tauri reads os.theme() once at startup. We subscribe to scheme, accent, contrast, and reduced-motion events so your app repaints when the user changes their OS settings."
        />
        <GapCard
          to="/chrome"
          linkLabel="See backdrops"
          icon={<BackdropIcon />}
          title="Vibrancy, Mica, Liquid Glass"
          body="Native blur effects with one call — Mica/Acrylic on Windows, NSVisualEffectView on macOS — plus a CSS-fallback approximation when the OS, build flag, or sandbox says no."
        />
      </div>
    </section>
  );
}

function WindowIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      strokeWidth="1.5"
      stroke="currentColor"
    >
      <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" />
      <path d="M2.5 7.5h15" />
      <circle cx="5" cy="5.5" r="0.7" fill="currentColor" />
      <circle cx="7" cy="5.5" r="0.7" fill="currentColor" />
      <circle cx="9" cy="5.5" r="0.7" fill="currentColor" />
    </svg>
  );
}

function MenuTrayIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      strokeWidth="1.5"
      stroke="currentColor"
    >
      <path d="M3 5h10" strokeLinecap="round" />
      <path d="M3 9h10" strokeLinecap="round" />
      <path d="M3 13h7" strokeLinecap="round" />
      <rect x="13" y="11.5" width="5" height="5" rx="1" />
      <circle cx="15.5" cy="14" r="0.7" fill="currentColor" />
    </svg>
  );
}

function ThemeIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      strokeWidth="1.5"
      stroke="currentColor"
    >
      <circle cx="10" cy="10" r="4" />
      <path
        d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BackdropIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      strokeWidth="1.5"
      stroke="currentColor"
    >
      <circle cx="7" cy="9" r="3.5" opacity="0.55" />
      <circle cx="13" cy="11" r="3.5" opacity="0.85" />
      <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" />
    </svg>
  );
}
