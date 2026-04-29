import { useEffect, useMemo, useState } from "react";
import { usePlatform } from "@native-ui/react";
import {
  onTrayAction,
  type TrayIconBitmap,
  type TraySchema,
} from "@native-ui/tauri";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { PageHeader } from "../components/PageHeader";
import { useTrayOverride } from "../components/AppChrome";
import { decodeTrayIcon } from "../lib/trayIcon";
import sinkIconUrl from "../assets/sink.png";

interface TrayItem {
  id: string;
  label: string;
  enabled: boolean;
}

const DEFAULT_ITEMS: TrayItem[] = [
  { id: "tray-show", label: "Show Window", enabled: true },
  { id: "tray-new-note", label: "New Note", enabled: true },
];

export function Tray() {
  const platform = usePlatform();
  const { setOverride } = useTrayOverride();
  const [tooltip, setTooltip] = useState("Kitchen Sink");
  const [items, setItems] = useState<TrayItem[]>(DEFAULT_ITEMS);
  const [iconBitmap, setIconBitmap] = useState<TrayIconBitmap | null>(null);
  const [lastAction, setLastAction] = useState<{
    id: string;
    at: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    decodeTrayIcon(sinkIconUrl)
      .then((bitmap) => {
        if (!cancelled) setIconBitmap(bitmap);
      })
      .catch((err: unknown) => {
        console.warn("[kitchen-sink] tray icon decode failed", err);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const schema: TraySchema | null = useMemo(() => {
    if (!iconBitmap) return null;
    return {
      iconRgba: iconBitmap,
      tooltip,
      menu: {
        items: [
          ...items
            .filter((it) => it.label.trim().length > 0)
            .map((it) => ({
              type: "item" as const,
              id: it.id,
              label: it.label,
              enabled: it.enabled,
            })),
          { type: "separator" as const },
          { type: "predefined" as const, kind: "quit" as const },
        ],
      },
    };
  }, [iconBitmap, tooltip, items]);

  // Push the demo's edits onto the always-on tray; restore the baseline
  // schema (Show Window + Quit) when the user navigates away.
  useEffect(() => {
    if (!schema) return;
    setOverride(schema);
    return () => setOverride(null);
  }, [schema, setOverride]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void onTrayAction(({ payload }) => {
      setLastAction({ id: payload.id, at: new Date().toLocaleTimeString() });
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  function updateItem(id: string, patch: Partial<TrayItem>) {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    );
  }

  function addItem() {
    if (items.length >= 6) return;
    const id = `tray-custom-${items.length + 1}`;
    setItems((prev) => [...prev, { id, label: `Item ${prev.length + 1}`, enabled: true }]);
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }

  async function notifyHidden() {
    let permission = await isPermissionGranted();
    if (!permission) {
      const result = await requestPermission();
      permission = result === "granted";
    }
    if (permission) {
      await sendNotification({
        title: "Kitchen Sink hidden",
        body: "Click the tray icon to bring it back.",
      });
    }
  }

  async function hideAndNotify() {
    await notifyHidden();
    await getCurrentWebviewWindow().hide();
  }

  return (
    <div className="page">
      <PageHeader
        title="System tray"
        subtitle="Live tray icon — driven by a declarative schema"
      />

      <section className="cards-grid-2" style={{ marginTop: 16 }}>
        <div className="w-card">
          <h3>Tooltip</h3>
          <p className="w-card-note">
            Edit and the live tray tooltip updates immediately via{" "}
            <code>trayApplyDeclarative</code>.
          </p>
          <input
            className="w-input"
            value={tooltip}
            onChange={(e) => setTooltip(e.target.value)}
            placeholder="Hover-text shown by the OS tray"
          />
          {platform === "linux" && (
            <span
              className="w-badge w-badge--warning"
              style={{ marginTop: 12 }}
            >
              Linux: tooltip is silently dropped
            </span>
          )}
        </div>

        <div className="w-card">
          <h3>Round-trip</h3>
          <p className="w-card-note">
            Hide the window, then restore it from the tray icon. Notifications
            help you find where it went.
          </p>
          <div className="w-card-row">
            <button className="w-btn w-btn--primary" onClick={hideAndNotify}>
              Hide window + notify
            </button>
            <button className="w-btn w-btn--secondary" onClick={notifyHidden}>
              Send test notification
            </button>
          </div>
          <div style={{ marginTop: 12, fontSize: 13 }}>
            <span style={{ color: "var(--nui-color-muted)" }}>
              Last tray action:
            </span>{" "}
            {lastAction ? (
              <strong>
                {lastAction.id}{" "}
                <span style={{ color: "var(--nui-color-muted)" }}>
                  @ {lastAction.at}
                </span>
              </strong>
            ) : (
              <span style={{ color: "var(--nui-color-muted)" }}>(none yet)</span>
            )}
          </div>
        </div>
      </section>

      <div className="w-card" style={{ marginTop: 16 }}>
        <h3>Menu items</h3>
        <p className="w-card-note">
          Right-click the tray icon to see this menu. Edit labels and toggle
          enabled state — changes propagate live.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {items.map((item) => (
            <div
              key={item.id}
              style={{ display: "flex", gap: 8, alignItems: "center" }}
            >
              <input
                className="w-input"
                style={{ flex: 1 }}
                value={item.label}
                onChange={(e) => updateItem(item.id, { label: e.target.value })}
                aria-label={`Tray item label for ${item.id}`}
              />
              <label className="w-switch">
                <input
                  type="checkbox"
                  checked={item.enabled}
                  onChange={(e) =>
                    updateItem(item.id, { enabled: e.target.checked })
                  }
                />
                <span className="w-switch-track" />
                <span style={{ fontSize: 12 }}>
                  {item.enabled ? "enabled" : "disabled"}
                </span>
              </label>
              <button
                className="w-btn w-btn--ghost"
                onClick={() => removeItem(item.id)}
                aria-label={`Remove ${item.label}`}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <button
            className="w-btn w-btn--secondary"
            onClick={addItem}
            disabled={items.length >= 6}
            aria-disabled={items.length >= 6}
          >
            Add item ({items.length}/6)
          </button>
        </div>
      </div>

    </div>
  );
}
