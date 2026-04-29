import { useEffect, useState } from "react";
import {
  getChromeMode,
  getPlatform,
  getPlatformInfo,
} from "@native-ui/react";
import {
  chromeApplyBackdrop,
  chromeSetCaptionButtonRects,
  type BackdropApplied,
  type BackdropType,
} from "@native-ui/tauri";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { PageHeader } from "../components/PageHeader";

interface BackdropChoice {
  type: BackdropType;
  label: string;
}

const BACKDROPS: BackdropChoice[] = [
  { type: "none", label: "None" },
  { type: "mica", label: "Mica" },
  { type: "acrylic", label: "Acrylic" },
  { type: "tabbed", label: "Tabbed" },
  { type: "vibrancy", label: "Vibrancy" },
  { type: "liquid-glass", label: "Liquid Glass" },
];

export function Chrome() {
  const mode = getChromeMode();
  const platform = getPlatform();
  const info = getPlatformInfo();
  const [toast, setToast] = useState<string | null>(null);
  const [pendingMode, setPendingMode] = useState<"native" | "custom" | null>(
    null,
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(id);
  }, [toast]);

  async function switchMode(next: "native" | "custom") {
    if (next === mode || pendingMode) return;
    const confirmed = await ask(
      `The app will close and relaunch in ${next} chrome. Unsaved work in this window will be lost.`,
      { title: "Switch chrome mode?", kind: "warning", okLabel: "Switch", cancelLabel: "Cancel" },
    );
    if (!confirmed) return;
    setPendingMode(next);
    setToast(`Switching to ${next} chrome — restarting…`);
    try {
      // The Rust handler persists the choice and calls process::exit(0). In
      // `tauri dev` the watcher restarts; in production the user relaunches.
      await invoke<void>("set_chrome_mode", { mode: next });
    } catch (err) {
      console.error("set_chrome_mode failed:", err);
      setPendingMode(null);
      setToast(`Failed to switch: ${(err as Error).message}`);
    }
  }

  async function applyBackdrop(choice: BackdropChoice) {
    try {
      const result: BackdropApplied = await chromeApplyBackdrop({
        type: choice.type,
      });
      setToast(`Backdrop ${choice.label}: applied = ${result.applied}`);
    } catch (err) {
      setToast(`Backdrop ${choice.label} failed: ${(err as Error).message}`);
    }
  }

  async function publishCaptionRects() {
    try {
      const els = ["min", "max", "close"].map(
        (k) =>
          document.querySelector(`[data-nui-window-control="${k}"]`) as
            | HTMLElement
            | null,
      );
      if (els.some((e) => !e)) {
        setToast("Caption buttons not visible — switch to custom chrome first.");
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      const toRect = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return {
          left: Math.round(r.left * dpr),
          top: Math.round(r.top * dpr),
          right: Math.round(r.right * dpr),
          bottom: Math.round(r.bottom * dpr),
        };
      };
      await chromeSetCaptionButtonRects({
        min: toRect(els[0]!),
        max: toRect(els[1]!),
        close: toRect(els[2]!),
      });
      setToast("Caption-button rects published");
    } catch (err) {
      setToast(`Publish failed: ${(err as Error).message}`);
    }
  }

  const supportsAnyBackdrop =
    info?.supportsMica ||
    info?.supportsAcrylic ||
    info?.supportsVibrancy ||
    info?.supportsLiquidGlass;

  return (
    <div className="page">
      <PageHeader
        title="Chrome modes"
        subtitle="@native-ui owns the titlebar, traffic lights, vibrancy, and caption-button hit-testing — Tauri stops at the window."
      />

      <div className="w-card">
        <h3>Mode selector</h3>
        <p className="w-card-note">
          <strong>Native</strong> hands chrome back to the OS — system titlebar,
          system menu bar (macOS), system caption buttons. Pick this for the
          most platform-faithful look.{" "}
          <strong>Custom</strong> renders the titlebar, traffic lights, and
          window controls in HTML so you can theme them and embed your own
          chrome — required for vibrancy backdrops, Win 11 snap-layouts hit
          testing, and apps that want a unified design across OSes.
        </p>
        <p className="w-card-note">
          Switching exits the process; <code>tauri dev</code> restarts in the
          new mode. Production users relaunch.
        </p>
        <div className="w-segmented" role="group" aria-label="Chrome mode">
          <button
            type="button"
            aria-pressed={mode === "native"}
            disabled={pendingMode !== null}
            onClick={() => switchMode("native")}
          >
            Native
          </button>
          <button
            type="button"
            aria-pressed={mode === "custom"}
            disabled={pendingMode !== null}
            onClick={() => switchMode("custom")}
          >
            Custom
          </button>
        </div>
        <p style={{ marginTop: 12, marginBottom: 0, fontSize: 13 }}>
          {mode === "custom"
            ? "Custom: titlebar drawn by @native-ui/react components."
            : "Native: the OS draws the titlebar and caption buttons."}
        </p>
      </div>

      <div className="w-card" style={{ marginTop: 16 }}>
        <h3>Live titlebar inspector</h3>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "auto 1fr",
            gap: "8px 16px",
            fontSize: 13,
            marginTop: 8,
          }}
        >
          <span style={{ color: "var(--nui-color-muted)" }}>Mode</span>
          <strong>{mode}</strong>
          <span style={{ color: "var(--nui-color-muted)" }}>Platform</span>
          <strong>{platform}</strong>
          <span style={{ color: "var(--nui-color-muted)" }}>OS version</span>
          <strong>{info?.version ?? "—"}</strong>
          <span style={{ color: "var(--nui-color-muted)" }}>
            Desktop environment
          </span>
          <strong>{info?.de ?? "—"}</strong>
          <span style={{ color: "var(--nui-color-muted)" }}>
            Native decorations
          </span>
          <strong>{info?.hasNativeDecorations ? "yes" : "no"}</strong>
        </div>
      </div>

      {supportsAnyBackdrop && (
        <div className="w-card" style={{ marginTop: 16 }}>
          <h3>Backdrop</h3>
          <p className="w-card-note">
            Each click invokes <code>chrome_apply_backdrop</code>. The
            <code> applied</code> field reports whether it ran natively or
            fell back to a CSS approximation.
          </p>
          <div className="w-card-row" style={{ flexWrap: "wrap" }}>
            {BACKDROPS.map((choice) => {
              const ok =
                choice.type === "none" ||
                (choice.type === "mica" && info?.supportsMica) ||
                (choice.type === "acrylic" && info?.supportsAcrylic) ||
                (choice.type === "tabbed" && info?.supportsMica) ||
                (choice.type === "vibrancy" && info?.supportsVibrancy) ||
                (choice.type === "liquid-glass" && info?.supportsLiquidGlass);
              return (
                <button
                  key={choice.type}
                  className="w-btn w-btn--secondary"
                  onClick={() => applyBackdrop(choice)}
                  disabled={!ok}
                  aria-disabled={!ok}
                  title={ok ? "" : "Not supported on this OS"}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {platform === "windows" && mode === "custom" && (
        <div className="w-card" style={{ marginTop: 16 }}>
          <h3>Snap Layouts hit-testing</h3>
          <p className="w-card-note">
            Re-publishes the min/max/close rects so the Win 11 HWND subclass can
            answer <code>WM_NCHITTEST</code> correctly. Trigger after a layout
            shift or DPI change.
          </p>
          <div className="w-card-row">
            <button className="w-btn w-btn--primary" onClick={publishCaptionRects}>
              Re-publish caption rects
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="w-toast-stack" role="status">
          <div className="w-toast">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} aria-label="Dismiss">
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
