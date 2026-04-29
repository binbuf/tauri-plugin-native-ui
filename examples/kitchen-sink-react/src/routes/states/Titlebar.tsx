import { Link } from "react-router-dom";

// Static snapshot for Lost Pixel — animations suppressed via CSS.
// AppLayout wraps this route, so [data-nui-titlebar] is present in the DOM.
export function StatesTitlebar() {
  return (
    <div className="page page--snapshot" style={{ animation: "none" }}>
      <h2>Titlebar snapshot</h2>
      <p>
        This page is a static visual regression target. The titlebar above is
        rendered by <code>AppLayout</code> and captured by Lost Pixel.
      </p>
      <Link to="/states">← Back to states</Link>
    </div>
  );
}
