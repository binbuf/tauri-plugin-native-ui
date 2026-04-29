import { Link } from "react-router-dom";

// Standalone page — NOT wrapped by AppLayout, so no custom <Titlebar> renders.
// The e2e chrome.spec.ts asserts [data-nui-titlebar] count === 0 on this route.
export function ChromeNative() {
  return (
    <div className="chrome-native-demo" data-nui-chrome="native">
      <h1>Native Chrome</h1>
      <p>
        In native chrome mode, the OS draws the titlebar, caption buttons, and
        (on macOS) the global menu bar. No HTML chrome elements are injected.
      </p>
      <Link to="/chrome">← Back to Chrome Modes</Link>
    </div>
  );
}
