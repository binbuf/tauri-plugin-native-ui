import { useEffect, useRef, useState } from "react";
import {
  applyAccent,
  useAccent,
  useContrast,
  useReducedMotion,
  useTheme,
} from "@native-ui/react";
import { themeGet, type AccentColor } from "@native-ui/tauri";
import { PageHeader } from "../components/PageHeader";

type SchemeMode = "light" | "auto" | "dark";

interface DemoAccent {
  name: string;
  rgba: [number, number, number, number];
}

const PALETTE: DemoAccent[] = [
  { name: "Adwaita blue", rgba: [53, 132, 228, 255] },
  { name: "Fluent blue", rgba: [0, 120, 215, 255] },
  { name: "Green", rgba: [16, 137, 62, 255] },
  { name: "Red", rgba: [192, 28, 40, 255] },
  { name: "Orange", rgba: [202, 80, 16, 255] },
  { name: "Purple", rgba: [136, 87, 184, 255] },
  { name: "Teal", rgba: [3, 152, 158, 255] },
  { name: "Pink", rgba: [197, 73, 124, 255] },
];

function rgbaToHex(rgba: number[]) {
  return `#${rgba
    .slice(0, 3)
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")}`;
}

function rgbaEqual(a: number[], b: number[]) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

export function Theme() {
  const scheme = useTheme();
  const accent = useAccent();
  const contrast = useContrast();
  const reducedMotion = useReducedMotion();

  // Cache the OS-provided accent at first render so we can render an "OS" tag
  // when the live accent matches and "Manual" when it diverges.
  const osAccentRef = useRef<AccentColor | null>(null);
  const [osAccent, setOsAccent] = useState<AccentColor | null>(null);
  useEffect(() => {
    void themeGet().then((snap) => {
      osAccentRef.current = snap.accent;
      setOsAccent(snap.accent);
    });
  }, []);

  // Track whether the user has overridden the scheme manually. "auto" removes
  // the data-color-scheme attribute and re-syncs from the OS via themeGet().
  const [schemeMode, setSchemeMode] = useState<SchemeMode>("auto");

  function setScheme(mode: SchemeMode) {
    setSchemeMode(mode);
    const root = document.documentElement;
    if (mode === "auto") {
      delete root.dataset.colorScheme;
      void themeGet().then((snap) => {
        root.dataset.colorScheme = snap.scheme;
      });
    } else {
      root.dataset.colorScheme = mode;
    }
  }

  function setAccent(palette: DemoAccent) {
    applyAccent({ rgba: palette.rgba, name: palette.name });
  }

  function resetAccent() {
    if (osAccentRef.current) {
      applyAccent(osAccentRef.current);
    } else {
      void themeGet().then((snap) => {
        osAccentRef.current = snap.accent;
        setOsAccent(snap.accent);
        applyAccent(snap.accent);
      });
    }
  }

  const isOsAccent =
    osAccent !== null && rgbaEqual(accent.rgba, osAccent.rgba);

  return (
    <div className="page">
      <PageHeader
        title="Theme"
        subtitle="Native OS scheme, accent, contrast, and reduced-motion"
      />

      <div className="w-card">
        <h3>Live readout</h3>
        <div data-nui-theme-readout className="theme-readout">
          <div className="theme-row">
            <span className="label">Scheme</span>
            <strong>{scheme}</strong>
          </div>
          <div className="theme-row">
            <span className="label">Contrast</span>
            <strong>{contrast}</strong>
          </div>
          <div className="theme-row">
            <span className="label">Reduced motion</span>
            <strong>{reducedMotion ? "yes" : "no"}</strong>
          </div>
          <div className="theme-row">
            <span className="label">Accent</span>
            <span
              className="accent-swatch"
              style={{ background: `rgb(${accent.rgba.slice(0, 3).join(",")})` }}
            />
            <strong>{rgbaToHex(accent.rgba)}</strong>
            <span
              className={`w-badge ${isOsAccent ? "" : "w-badge--warning"}`}
              style={{ marginLeft: 8 }}
            >
              {isOsAccent ? "OS" : "Manual"}
            </span>
          </div>
        </div>
      </div>

      <div className="w-card" style={{ marginTop: 16 }}>
        <h3>Color scheme</h3>
        <p className="w-card-note">
          Override the rendered scheme manually, or follow the OS preference.
        </p>
        <div className="w-segmented" role="group" aria-label="Color scheme">
          <button
            type="button"
            aria-pressed={schemeMode === "light"}
            onClick={() => setScheme("light")}
          >
            Light
          </button>
          <button
            type="button"
            aria-pressed={schemeMode === "auto"}
            onClick={() => setScheme("auto")}
          >
            Auto: follow OS
          </button>
          <button
            type="button"
            aria-pressed={schemeMode === "dark"}
            onClick={() => setScheme("dark")}
          >
            Dark
          </button>
        </div>
        <p
          style={{
            marginTop: 12,
            marginBottom: 0,
            fontSize: 13,
          }}
        >
          Source:{" "}
          <strong>
            {schemeMode === "auto" ? "OS (auto)" : "manual override"}
          </strong>
        </p>
      </div>

      <div className="w-card" style={{ marginTop: 16 }}>
        <h3>Accent</h3>
        <p className="w-card-note">
          Override holds until you click <em>Reset to OS accent</em> or the OS
          emits a new accent.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "center",
          }}
        >
          {PALETTE.map((p) => (
            <button
              key={p.name}
              type="button"
              aria-label={`Set accent ${p.name}`}
              title={p.name}
              onClick={() => setAccent(p)}
              style={{
                width: 28,
                height: 28,
                borderRadius: "50%",
                border:
                  rgbaEqual(accent.rgba, p.rgba)
                    ? "2px solid var(--nui-color-fg)"
                    : "1px solid var(--nui-color-border)",
                background: `rgb(${p.rgba.slice(0, 3).join(",")})`,
                cursor: "default",
                padding: 0,
              }}
            />
          ))}
          <button
            className="w-btn w-btn--secondary"
            onClick={resetAccent}
            aria-label="Reset accent to OS value"
          >
            Reset to OS accent
          </button>
        </div>
      </div>

      <div className="w-card" style={{ marginTop: 16 }}>
        <h3>Component preview</h3>
        <p className="w-card-note">
          Components below all read accent + scheme tokens — flipping either
          repaints the row instantly.
        </p>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 16,
            alignItems: "center",
          }}
        >
          <button className="w-btn w-btn--primary">Primary</button>
          <button className="w-btn w-btn--secondary">Secondary</button>
          <label className="w-checkbox">
            <input type="checkbox" defaultChecked />
            <span>Checkbox</span>
          </label>
          <label className="w-switch">
            <input type="checkbox" defaultChecked />
            <span className="w-switch-track" />
            <span>Switch</span>
          </label>
          <input
            type="range"
            className="w-slider"
            defaultValue={50}
            aria-label="Slider preview"
          />
          <div className="w-progress" aria-label="Progress preview">
            <div style={{ width: "60%" }} />
          </div>
          <input
            className="w-input"
            placeholder="Focused input"
            aria-label="Input preview"
          />
          <span className="w-spinner" aria-label="Spinner preview" />
          <span className="w-badge">Accent badge</span>
        </div>
      </div>
    </div>
  );
}
