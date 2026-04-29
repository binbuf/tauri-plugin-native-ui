import { useCallback, useEffect, useRef, useState } from "react";
import { loadState, newNote, saveState, type Note } from "./notes-store";

interface UseNotes {
  notes: Note[];
  selectedId: string | null;
  selected: Note | null;
  ready: boolean;
  select: (id: string) => void;
  create: () => Note;
  update: (id: string, patch: Partial<Pick<Note, "title" | "body">>) => void;
  remove: (id: string) => void;
}

export function useNotes(): UseNotes {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const saveTimer = useRef<number | null>(null);

  // Initial load.
  useEffect(() => {
    let cancelled = false;
    void loadState().then((state) => {
      if (cancelled) return;
      setNotes(state.notes);
      setSelectedId(state.selectedId);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced persist on every change after initial load.
  useEffect(() => {
    if (!ready) return;
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
    }
    saveTimer.current = window.setTimeout(() => {
      void saveState({ notes, selectedId });
    }, 300);
    return () => {
      if (saveTimer.current !== null) {
        window.clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
    };
  }, [notes, selectedId, ready]);

  const select = useCallback((id: string) => {
    setSelectedId(id);
  }, []);

  const create = useCallback((): Note => {
    const note = newNote();
    setNotes((prev) => [note, ...prev]);
    setSelectedId(note.id);
    return note;
  }, []);

  const update = useCallback(
    (id: string, patch: Partial<Pick<Note, "title" | "body">>) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n,
        ),
      );
    },
    [],
  );

  const remove = useCallback((id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
    setSelectedId((prev) => (prev === id ? null : prev));
  }, []);

  const selected = notes.find((n) => n.id === selectedId) ?? null;

  return { notes, selectedId, selected, ready, select, create, update, remove };
}
