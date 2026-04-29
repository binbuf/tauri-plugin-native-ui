import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getPlatform,
  getPlatformInfo,
  useAccent,
  useContrast,
  useReducedMotion,
  useTheme,
} from "@native-ui/react";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { PageHeader } from "../components/PageHeader";
import { launchMiniApp } from "../apps/launcher";

type PermissionState = "default" | "granted" | "denied";

function rgbaToHex(rgba: number[]) {
  return `#${rgba
    .slice(0, 3)
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
}

export function Home() {
  const scheme = useTheme();
  const accent = useAccent();
  const contrast = useContrast();
  const reducedMotion = useReducedMotion();
  const platform = getPlatform();
  const info = getPlatformInfo();

  const [permission, setPermission] = useState<PermissionState>("default");

  useEffect(() => {
    void isPermissionGranted().then((granted) => {
      setPermission(granted ? "granted" : "default");
    });
  }, []);

  async function ensurePermission(): Promise<boolean> {
    if (await isPermissionGranted()) {
      setPermission("granted");
      return true;
    }
    const result = await requestPermission();
    setPermission(result === "granted" ? "granted" : "denied");
    return result === "granted";
  }

  async function sendBasicNotification() {
    if (!(await ensurePermission())) return;
    await sendNotification({
      title: "Hello from Kitchen Sink",
      body: "This is a real OS notification.",
    });
  }

  return (
    <div className="page">
      <PageHeader
        title="Kitchen Sink"
        subtitle="Live demos of the @native-ui/react surface"
      />

      <section className="cards-grid-2">
        <div className="w-card">
          <h3>System theme</h3>
          <p className="w-card-note">
            Live values from <code>useTheme()</code>, <code>useAccent()</code>,
            and friends. <Link to="/theme">Manage →</Link>
          </p>
          <dl className="readout-grid">
            <dt>Scheme</dt>
            <dd><strong>{scheme}</strong></dd>
            <dt>Accent</dt>
            <dd>
              <span
                className="accent-swatch"
                style={{
                  background: `rgb(${accent.rgba.slice(0, 3).join(",")})`,
                }}
              />
              <strong>{rgbaToHex(accent.rgba)}</strong>
            </dd>
            <dt>Contrast</dt>
            <dd><strong>{contrast}</strong></dd>
            <dt>Reduced motion</dt>
            <dd><strong>{reducedMotion ? "yes" : "no"}</strong></dd>
          </dl>
        </div>

        <div className="w-card">
          <h3>Platform</h3>
          <p className="w-card-note">
            From <code>platformInfo()</code> at bootstrap. Stable for the
            lifetime of the process.
          </p>
          <dl className="readout-grid">
            <dt>OS</dt>
            <dd><strong>{platform}</strong></dd>
            <dt>Version</dt>
            <dd><strong>{info?.version ?? "—"}</strong></dd>
            <dt>Desktop env</dt>
            <dd><strong>{info?.de ?? "—"}</strong></dd>
            <dt>Native chrome</dt>
            <dd>
              <strong>{info?.hasNativeDecorations ? "yes" : "no"}</strong>
            </dd>
            <dt>Mica / Acrylic</dt>
            <dd>
              <strong>
                {info?.supportsMica ? "Mica" : ""}
                {info?.supportsMica && info?.supportsAcrylic ? " · " : ""}
                {info?.supportsAcrylic ? "Acrylic" : ""}
                {!info?.supportsMica && !info?.supportsAcrylic ? "—" : ""}
              </strong>
            </dd>
          </dl>
        </div>

        <div className="w-card">
          <h3>Notifications</h3>
          <p className="w-card-note">
            Wires <code>@tauri-apps/plugin-notification</code>. First click
            requests permission.
          </p>
          <div className="w-card-row">
            <button
              className="w-btn w-btn--primary"
              onClick={sendBasicNotification}
            >
              Send notification
            </button>
          </div>
          <div style={{ marginTop: 12, fontSize: 13 }}>
            <span style={{ color: "var(--nui-color-muted)" }}>Permission:</span>{" "}
            <strong>{permission}</strong>
          </div>
        </div>

      </section>

      <button
        type="button"
        onClick={() => void launchMiniApp("notes")}
        className="w-card spotlight-card"
        style={{
          display: "block",
          marginTop: 16,
          textAlign: "left",
          color: "inherit",
          cursor: "pointer",
          width: "100%",
          font: "inherit",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <div style={{ flex: 1 }}>
            <h3 style={{ marginBottom: 4 }}>
              Notes — built-out mini app
              <span className="w-badge" style={{ marginLeft: 8 }}>
                Real
              </span>
            </h3>
            <p
              style={{
                margin: 0,
                color: "var(--nui-color-muted)",
                fontSize: 13,
              }}
            >
              Classic Notepad styling with persistent storage, save
              notifications, and a tray quick-action.{" "}
              <strong>Launch in new window →</strong>
            </p>
          </div>
        </div>
      </button>

      <style>{`
        .readout-grid {
          display: grid;
          grid-template-columns: auto 1fr;
          gap: 4px 16px;
          margin: 0;
          font-size: 13px;
          align-items: center;
        }
        .readout-grid dt {
          color: var(--nui-color-muted);
        }
        .readout-grid dd {
          margin: 0;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .spotlight-card:hover {
          background: var(--nui-color-card-bg-hover, var(--nui-color-card-bg));
          border-color: var(--nui-accent);
        }
      `}</style>
    </div>
  );
}
