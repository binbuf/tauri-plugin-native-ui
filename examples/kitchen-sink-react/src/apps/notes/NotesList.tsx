import type { Note } from "./notes-store";

interface NotesListProps {
  notes: Note[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}

function previewBody(body: string): string {
  const trimmed = body.trim().split("\n")[0]?.slice(0, 60) ?? "";
  return trimmed || "(no additional text)";
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  if (
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate()
  ) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString();
}

export function NotesList({
  notes,
  selectedId,
  onSelect,
  onNew,
  onDelete,
}: NotesListProps) {
  return (
    <div className="notes-list">
      <div className="notes-list-toolbar">
        <strong style={{ fontSize: 12, color: "var(--nui-color-muted)" }}>
          {notes.length} note{notes.length === 1 ? "" : "s"}
        </strong>
        <button
          type="button"
          className="notes-list-new"
          onClick={onNew}
          aria-label="New note"
        >
          + New
        </button>
      </div>
      {notes.length === 0 ? (
        <div className="notes-list-empty">
          No notes yet. <button onClick={onNew}>Create one</button>.
        </div>
      ) : (
        <ul>
          {notes.map((note) => (
            <li key={note.id}>
              <button
                type="button"
                className="notes-list-item"
                aria-current={note.id === selectedId ? "true" : undefined}
                onClick={() => onSelect(note.id)}
              >
                <span className="notes-list-item-title">
                  {note.title || "Untitled"}
                </span>
                <span className="notes-list-item-meta">
                  <span>{formatTime(note.updatedAt)}</span>
                </span>
                <span className="notes-list-item-preview">
                  {previewBody(note.body)}
                </span>
              </button>
              <button
                type="button"
                className="notes-list-item-delete"
                aria-label={`Delete ${note.title || "Untitled"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(note.id);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
