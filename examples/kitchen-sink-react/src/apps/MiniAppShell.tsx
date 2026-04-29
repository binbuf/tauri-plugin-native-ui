import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import {
  Titlebar,
  TrafficLights,
  WindowControls,
  useAccent,
} from "@native-ui/react";
import { MiniAppStub } from "../components/MiniAppStub";

const NotesApp = lazy(() => import("./notes/NotesApp"));

function Loading() {
  return (
    <div className="page">
      <p>Loading…</p>
    </div>
  );
}

export function MiniAppShell() {
  // Keep the OS-accent CSS vars in sync for this window.
  useAccent();

  return (
    <BrowserRouter>
      <div className="mini-app-shell">
        <Titlebar>
          <Titlebar.LeftSlot>
            <TrafficLights inset={{ x: 19, y: 18 }} />
          </Titlebar.LeftSlot>
          <Titlebar.CenterSlot />
          <Titlebar.RightSlot>
            <WindowControls />
          </Titlebar.RightSlot>
        </Titlebar>
        <main className="mini-app-content">
          <Routes>
            <Route
              path="/mini/notes"
              element={
                <Suspense fallback={<Loading />}>
                  <NotesApp />
                </Suspense>
              }
            />
            <Route
              path="/mini/calendar"
              element={<MiniAppStub name="Calendar" />}
            />
            <Route
              path="/mini/calculator"
              element={<MiniAppStub name="Calculator" />}
            />
            <Route
              path="/mini/contacts"
              element={<MiniAppStub name="Contacts" />}
            />
            <Route
              path="/mini/music"
              element={<MiniAppStub name="Music" />}
            />
            <Route path="*" element={<Navigate replace to="/mini/notes" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
