import { useState } from "react";
import {
  Button,
  Dialog,
  DialogTrigger,
  Heading,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
} from "react-aria-components";

export function ModalCard() {
  return (
    <div className="w-card">
      <h3>Modal / dialog</h3>
      <p className="w-card-note">
        Focus trap, ESC to close, click overlay to dismiss — react-aria handles
        all of it.
      </p>
      <DialogTrigger>
        <Button className="w-btn w-btn--primary">Open dialog</Button>
        <ModalOverlay className="w-modal-overlay" isDismissable>
          <Modal className="w-modal">
            <Dialog>
              {({ close }: { close: () => void }) => (
                <>
                  <div className="w-modal-header">
                    <Heading slot="title" style={{ margin: 0, fontSize: 14 }}>
                      Confirm action
                    </Heading>
                  </div>
                  <div className="w-modal-body">
                    <p style={{ margin: 0 }}>
                      Are you sure you want to delete this project? This cannot
                      be undone.
                    </p>
                  </div>
                  <div className="w-modal-footer">
                    <Button className="w-btn w-btn--secondary" onPress={close}>
                      Cancel
                    </Button>
                    <Button className="w-btn w-btn--destructive" onPress={close}>
                      Delete
                    </Button>
                  </div>
                </>
              )}
            </Dialog>
          </Modal>
        </ModalOverlay>
      </DialogTrigger>
    </div>
  );
}

export function PopoverCard() {
  return (
    <div className="w-card">
      <h3>Popover</h3>
      <p className="w-card-note">Anchored panel with arbitrary content.</p>
      <DialogTrigger>
        <Button className="w-btn w-btn--secondary">Open popover</Button>
        <Popover className="w-popover">
          <Dialog>
            <Heading slot="title" style={{ margin: 0, fontSize: 13 }}>
              Notifications
            </Heading>
            <p style={{ margin: "8px 0 0", color: "var(--nui-color-muted)" }}>
              You have 3 unread messages and 1 mention.
            </p>
            <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
              <Button className="w-btn w-btn--ghost">Dismiss all</Button>
              <Button className="w-btn w-btn--primary">Open inbox</Button>
            </div>
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  );
}

export function DropdownCard() {
  return (
    <div className="w-card">
      <h3>Dropdown menu</h3>
      <p className="w-card-note">
        Anchored action list — full keyboard navigation via react-aria.
      </p>
      <MenuTrigger>
        <Button className="w-btn w-btn--secondary">Actions ▾</Button>
        <Popover className="w-dropdown" placement="bottom start">
          <Menu>
            <MenuItem className="w-dropdown-item">Edit</MenuItem>
            <MenuItem className="w-dropdown-item">Duplicate</MenuItem>
            <MenuItem className="w-dropdown-item">Move to folder…</MenuItem>
            <MenuItem className="w-dropdown-item" isDisabled>
              Archive (disabled)
            </MenuItem>
            <MenuItem className="w-dropdown-item">Delete</MenuItem>
          </Menu>
        </Popover>
      </MenuTrigger>
    </div>
  );
}

export function DrawerCard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="w-card">
      <h3>Drawer / sidesheet</h3>
      <p className="w-card-note">Slide-in panel from the right edge.</p>
      <button className="w-btn w-btn--primary" onClick={() => setOpen(true)}>
        Open drawer
      </button>
      {open && (
        <>
          <div
            className="w-drawer-overlay"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="w-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
          >
            <div className="w-drawer-header">
              Settings
              <button
                className="w-btn w-btn--ghost w-btn--icon"
                onClick={() => setOpen(false)}
                aria-label="Close"
                style={{ float: "right" }}
              >
                ✕
              </button>
            </div>
            <div className="w-drawer-body">
              <p style={{ marginTop: 0 }}>
                Drawers are great for forms, filters, and configuration that
                needs more room than a popover.
              </p>
              <label className="w-checkbox" style={{ marginTop: 12 }}>
                <input type="checkbox" defaultChecked />
                Send anonymous telemetry
              </label>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
