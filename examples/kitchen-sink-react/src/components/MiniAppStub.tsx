import { PageHeader } from "./PageHeader";
import { launchMiniApp } from "../apps/launcher";

interface MiniAppStubProps {
  name: string;
}

export function MiniAppStub({ name }: MiniAppStubProps) {
  return (
    <div className="page">
      <PageHeader title={name} subtitle="TODO mini app" />
      <div className="w-empty">
        <strong>Coming soon</strong>
        <span>
          {name} is a placeholder. The Notes mini app is the built-out example
          using <code>@tauri-apps/plugin-store</code>, notifications, and the
          tray + menu schemas.
        </span>
        <button
          type="button"
          className="w-btn w-btn--primary"
          onClick={() => void launchMiniApp("notes")}
        >
          Open Notes
        </button>
      </div>
    </div>
  );
}
