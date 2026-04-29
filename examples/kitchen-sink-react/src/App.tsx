import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppChrome";
import { Chrome } from "./routes/Chrome";
import { ChromeNative } from "./routes/ChromeNative";
import { Home } from "./routes/Home";
import { StatesTitlebar } from "./routes/states/Titlebar";
import { Theme } from "./routes/Theme";
import { Tray } from "./routes/Tray";

// Lazy-loaded routes — kept off the initial bundle since they pull in
// react-aria-components MenuTrigger/Modal/Tooltip and the full widget gallery.
const PrimitiveCategory = lazy(() => import("./routes/Widgets"));

function Loading() {
  return (
    <div className="page">
      <p>Loading…</p>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Standalone — no AppChrome — kept for the e2e contract that asserts
            `[data-nui-titlebar]` is absent on this route. */}
        <Route path="/chrome/native" element={<ChromeNative />} />

        {/* Routes wrapped by AppLayout (sidebar + titlebar + main). */}
        <Route element={<AppLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/chrome" element={<Chrome />} />
          {/* /chrome/custom is preserved for the e2e contract — it asserts
              `[data-nui-titlebar]` and `[data-nui-window-control=close]` are
              visible. AppLayout wraps `/chrome` so the redirect satisfies both. */}
          <Route
            path="/chrome/custom"
            element={<Navigate replace to="/chrome" />}
          />
          <Route path="/tray" element={<Tray />} />
          <Route path="/theme" element={<Theme />} />
          <Route
            path="/widgets"
            element={<Navigate replace to="/primitives/icons" />}
          />
          {(["icons", "inputs", "display", "containers"] as const).map(
            (id) => (
              <Route
                key={id}
                path={`/primitives/${id}`}
                element={
                  <Suspense fallback={<Loading />}>
                    <PrimitiveCategory categoryId={id} />
                  </Suspense>
                }
              />
            ),
          )}
          <Route path="/states/titlebar" element={<StatesTitlebar />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
