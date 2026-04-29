import { Link } from "react-router-dom";

// Standalone page — NOT wrapped by AppLayout, so no custom <Titlebar> renders.
// The e2e chrome.spec.ts asserts [data-nui-titlebar] count === 0 on this route.
export function ChromeNative() {
  return (
    <div className="chrome-native-demo" data-nui-chrome="native">
      <header className="chrome-native-demo__header">
        <h1>Native chrome</h1>
        <p>
          What `chrome: 'native'` gives you — and what the rest of the
          plugin keeps doing whether or not you draw the titlebar yourself.
        </p>
      </header>

      <section className="chrome-native-demo__cards">
        <article className="w-card">
          <h3>Drawn by the OS</h3>
          <ul className="chrome-native-demo__list">
            <li>
              <strong>Titlebar</strong> — system font, system colors, system
              window controls.
            </li>
            <li>
              <strong>Caption buttons</strong> — minimize, maximize, close
              from the OS shell. Snap-layouts on Win 11 and the green-zoom
              menu on macOS work without any wiring from the app.
            </li>
            <li>
              <strong>Menu bar</strong> — on macOS the schema you push via
              `menuApplyDeclarative` populates the global menu bar at the
              top of the screen. On Windows / Linux you don't get an HTML
              menu bar in this mode.
            </li>
          </ul>
        </article>

        <article className="w-card">
          <h3>Still works in native mode</h3>
          <ul className="chrome-native-demo__list">
            <li>
              <strong>Backdrops</strong> — `chromeApplyBackdrop()` still
              paints Mica / Acrylic / Vibrancy on the window background;
              the OS titlebar sits on top and inherits the effect.
            </li>
            <li>
              <strong>Theme hooks</strong> — `useTheme`, `useAccent`,
              `useContrast`, `useReducedMotion` subscribe to OS changes
              regardless of chrome mode.
            </li>
            <li>
              <strong>Declarative tray</strong> — `useTray(schema)` keeps
              the system tray icon and menu in sync with React state.
            </li>
            <li>
              <strong>Declarative menus</strong> — the same
              `menuApplyDeclarative` schema drives the macOS menu bar in
              native mode and the HTML `&lt;MenuBar&gt;` in custom mode.
            </li>
          </ul>
        </article>
      </section>

      <p className="chrome-native-demo__footer">
        <Link to="/chrome">← Back to chrome modes</Link>
      </p>
    </div>
  );
}
