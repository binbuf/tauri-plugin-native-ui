// SPDX-License-Identifier: MIT OR Apache-2.0

import { type MouseEvent, type ReactNode, useCallback, useEffect } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getChromeMode, getPlatform } from "../bootstrap";
import { DragRegion } from "./DragRegion";

export interface TitlebarProps {
  children?: ReactNode;
  className?: string;
  hasToolbar?: boolean;
}

interface SlotProps {
  children?: ReactNode;
  className?: string;
}

function Slot({
  position,
  children,
  className,
}: SlotProps & { position: "left" | "center" | "right" }) {
  return (
    <div
      className={`nui-titlebar__slot nui-titlebar__slot--${position}${className ? ` ${className}` : ""}`}
    >
      {children}
    </div>
  );
}

interface TitlebarComponent {
  (props: TitlebarProps): ReactNode;
  LeftSlot: (props: SlotProps) => ReactNode;
  CenterSlot: (props: SlotProps) => ReactNode;
  RightSlot: (props: SlotProps) => ReactNode;
}

export const Titlebar: TitlebarComponent = (({ children, className, hasToolbar }: TitlebarProps) => {
  if (getChromeMode() !== "custom") return null;
  const platform = getPlatform();

  const handleDoubleClick = useCallback((e: MouseEvent<HTMLElement>) => {
    if (platform !== "macos") return;
    if ((e.target as Element).closest('button, a, input, [role="button"], [role="menuitem"], [role="menu"]')) return;
    void getCurrentWebviewWindow().toggleMaximize();
  }, [platform]);

  useEffect(() => {
    const root = document.documentElement;
    if (hasToolbar) {
      root.dataset.withToolbar = "";
    } else {
      delete root.dataset.withToolbar;
    }
    return () => { delete root.dataset.withToolbar; };
  }, [hasToolbar]);

  return (
    <header
      role="banner"
      className={`nui-titlebar nui-titlebar--${platform}${hasToolbar ? " nui-titlebar--with-toolbar" : ""}${className ? ` ${className}` : ""}`}
      data-platform={platform}
      data-nui-titlebar=""
      data-tauri-drag-region
      onDoubleClick={handleDoubleClick}
    >
      <DragRegion />
      <div className="nui-titlebar__content" data-tauri-drag-region>{children}</div>
    </header>
  );
}) as TitlebarComponent;

Titlebar.LeftSlot = (props: SlotProps) => <Slot position="left" {...props} />;
Titlebar.CenterSlot = (props: SlotProps) => <Slot position="center" {...props} />;
Titlebar.RightSlot = (props: SlotProps) => <Slot position="right" {...props} />;
