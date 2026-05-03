import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Outlet, useNavigate } from "react-router-dom";
import {
  DragRegion,
  MenuBar,
  MenuSchemaProvider,
  Titlebar,
  TrafficLights,
  WindowControls,
  useAccent,
  useTray,
} from "@native-ui/react";
import {
  onMenuAction,
  onTrayAction,
  type TrayIconBitmap,
  type TraySchema,
} from "@native-ui/tauri";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { MENU_SCHEMA } from "../schema";
import { Sidebar } from "./Sidebar";
import { launchMiniApp } from "../apps/launcher";
import { decodeTrayIcon } from "../lib/trayIcon";
import sinkIcon from "../assets/sink.png";

interface TrayOverrideContextValue {
  setOverride: (schema: TraySchema | null) => void;
}

const TrayOverrideContext = createContext<TrayOverrideContextValue>({
  setOverride: () => {},
});

export function useTrayOverride(): TrayOverrideContextValue {
  return useContext(TrayOverrideContext);
}

function buildBaselineSchema(icon: TrayIconBitmap): TraySchema {
  return {
    iconRgba: icon,
    tooltip: "Kitchen Sink",
    menu: {
      items: [
        { type: "item", id: "tray-show", label: "Show Window", enabled: true },
        { type: "separator" },
        { type: "predefined", kind: "quit" },
      ],
    },
  };
}

function TrayHost({ children }: { children: ReactNode }) {
  const [iconBitmap, setIconBitmap] = useState<TrayIconBitmap | null>(null);
  const [override, setOverrideState] = useState<TraySchema | null>(null);

  useEffect(() => {
    let cancelled = false;
    decodeTrayIcon(sinkIcon)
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

  const baselineSchema = useMemo<TraySchema | null>(() => {
    if (!iconBitmap) return null;
    return buildBaselineSchema(iconBitmap);
  }, [iconBitmap]);

  useTray(override ?? baselineSchema);

  const value = useMemo<TrayOverrideContextValue>(
    () => ({ setOverride: setOverrideState }),
    [],
  );

  return (
    <TrayOverrideContext.Provider value={value}>
      {children}
    </TrayOverrideContext.Provider>
  );
}

export function AppLayout() {
  const navigate = useNavigate();

  // Mount the OS-accent subscription at the layout level so the
  // `native-ui://accent-changed` event listener survives /theme unmounts.
  // The hook self-applies channel CSS vars; return value unused here.
  useAccent();

  useEffect(() => {
    let unMenu: (() => void) | undefined;
    let unTray: (() => void) | undefined;

    void onMenuAction(({ payload }) => {
      switch (payload.id) {
        case "view-home":         navigate("/"); return;
        case "view-chrome":       navigate("/chrome"); return;
        case "view-tray":         navigate("/tray"); return;
        case "view-theme":        navigate("/theme"); return;
        case "view-widgets":      navigate("/primitives/icons"); return;
        case "view-notes":        void launchMiniApp("notes"); return;
        case "file-new":
          void launchMiniApp("notes", { newNote: true });
          return;
        case "help-check-updates":
          window.alert("No updates available (demo)");
          return;
        case "__nui_predefined__:about":
          window.alert("Kitchen Sink — @native-ui showcase");
          return;
        default:
          // Predefined window/clipboard kinds run their default action via
          // the library's MenuBar dispatcher; nothing more to do here.
          return;
      }
    }).then((fn) => {
      unMenu = fn;
    });

    void onTrayAction(({ payload }) => {
      if (payload.id === "tray-show") {
        void getCurrentWebviewWindow()
          .show()
          .then(() => getCurrentWebviewWindow().setFocus());
        return;
      }
      if (payload.id === "tray-new-note") {
        void launchMiniApp("notes", { newNote: true });
        return;
      }
    }).then((fn) => {
      unTray = fn;
    });

    return () => {
      unMenu?.();
      unTray?.();
    };
  }, [navigate]);

  return (
    <MenuSchemaProvider schema={MENU_SCHEMA}>
      <TrayHost>
        <div className="app-shell">
          <Titlebar>
            <Titlebar.LeftSlot>
              <TrafficLights inset={{ x: 12, y: 7 }} />
              <MenuBar
                icon={<img src={sinkIcon} alt="" />}
                appName="Kitchen Sink"
              />
            </Titlebar.LeftSlot>
            <Titlebar.CenterSlot>
              <span className="nui-titlebar__title">Kitchen Sink</span>
            </Titlebar.CenterSlot>
            <Titlebar.RightSlot>
              <WindowControls />
            </Titlebar.RightSlot>
          </Titlebar>
          <Sidebar />
          <main className="main-content">
            <Outlet />
          </main>
        </div>
      </TrayHost>
    </MenuSchemaProvider>
  );
}

export { DragRegion };
