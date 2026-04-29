import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { listen } from "@tauri-apps/api/event";
import { onMenuAction } from "@native-ui/tauri";
import { NotesList } from "./NotesList";
import { NoteEditor } from "./NoteEditor";
import { useNotes } from "./useNotes";
import "./notes.css";

export default function NotesApp() {
  const { notes, selected, selectedId, ready, select, create, update, remove } =
    useNotes();
  const [searchParams, setSearchParams] = useSearchParams();
  const [wordWrap, setWordWrap] = useState(false);
  const consumedNewParam = useRef(false);

  // The menubar's File → New emits `view-notes` to navigate here, then `file-new`
  // to actually create. Tray "Quick Note" navigates with ?new=1. Both paths land
  // here, where we dedupe via consumedNewParam so re-entrancy doesn't spam notes.
  useEffect(() => {
    if (!ready) return;
    const wantsNew = searchParams.get("new") === "1";
    if (wantsNew && !consumedNewParam.current) {
      consumedNewParam.current = true;
      create();
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }, [ready, searchParams, setSearchParams, create]);

  // Listen for the global file-new menu action so Cmd+N (caught by the package
  // accelerator interceptor) creates a new note when Notes is the active route.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void onMenuAction(({ payload }) => {
      if (payload.id === "file-new") {
        create();
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [create]);

  // The launcher emits this when re-launching a Notes window that's already
  // open with `{ newNote: true }`. Fresh windows handle the same intent via
  // the `?new=1` query param above.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen("mini:new-note", () => create()).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [create]);

  async function explicitSave() {
    if (!selected) return;
    // Reading state via useNotes' debounced effect already persists, but the
    // user pressed Save explicitly — fire a notification so they get the
    // "I committed your work" feedback that classic Notepad never had.
    let permission = await isPermissionGranted();
    if (!permission) {
      permission = (await requestPermission()) === "granted";
    }
    if (permission) {
      await sendNotification({
        title: "Note saved",
        body: selected.title || "Untitled",
      });
    }
  }

  if (!ready) {
    return (
      <div className="notes-app" data-empty="true">
        <div className="notes-list" />
        <div className="notes-editor-empty">Loading…</div>
      </div>
    );
  }

  return (
    <div className="notes-app" data-empty={notes.length === 0 ? "true" : "false"}>
      <NotesList
        notes={notes}
        selectedId={selectedId}
        onSelect={select}
        onNew={create}
        onDelete={remove}
      />
      {selected ? (
        <NoteEditor
          note={selected}
          wordWrap={wordWrap}
          onChange={(patch) => update(selected.id, patch)}
          onToggleWordWrap={() => setWordWrap((w) => !w)}
          onSave={explicitSave}
        />
      ) : (
        <div className="notes-editor-empty">
          <span>No note selected.</span>
          <button onClick={create}>Create a new note</button>
        </div>
      )}
    </div>
  );
}
