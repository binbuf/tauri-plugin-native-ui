// SPDX-License-Identifier: MIT OR Apache-2.0

import { type ReactNode } from "react";
import { getChromeMode, getPlatform } from "../bootstrap";
import { DragRegion } from "./DragRegion";

export interface TitlebarProps {
  children?: ReactNode;
  className?: string;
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

export const Titlebar: TitlebarComponent = (({ children, className }: TitlebarProps) => {
  if (getChromeMode() !== "custom") return null;
  const platform = getPlatform();
  return (
    <header
      role="banner"
      className={`nui-titlebar nui-titlebar--${platform}${className ? ` ${className}` : ""}`}
      data-platform={platform}
      data-nui-titlebar=""
    >
      <DragRegion />
      <div className="nui-titlebar__content">{children}</div>
    </header>
  );
}) as TitlebarComponent;

Titlebar.LeftSlot = (props: SlotProps) => <Slot position="left" {...props} />;
Titlebar.CenterSlot = (props: SlotProps) => <Slot position="center" {...props} />;
Titlebar.RightSlot = (props: SlotProps) => <Slot position="right" {...props} />;
