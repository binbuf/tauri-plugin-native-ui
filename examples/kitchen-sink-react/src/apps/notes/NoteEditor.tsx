import { useEffect, useRef, useState } from "react";
import type { Note } from "./notes-store";

interface NoteEditorProps {
  note: Note;
  wordWrap: boolean;
  onChange: (patch: Partial<Pick<Note, "title" | "body">>) => void;
  onToggleWordWrap: () => void;
  onSave: () => void;
}

interface CursorPos {
  line: number;
  col: number;
}

function computeCursor(value: string, index: number): CursorPos {
  let line = 1;
  let col = 1;
  for (let i = 0; i < index; i++) {
    if (value.charCodeAt(i) === 10 /* \n */) {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
  }
  return { line, col };
}

export function NoteEditor({
  note,
  wordWrap,
  onChange,
  onToggleWordWrap,
  onSave,
}: NoteEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [cursor, setCursor] = useState<CursorPos>({ line: 1, col: 1 });

  // Re-focus the textarea when the active note changes (matches Notepad's
  // "always-typing-ready" feel).
  useEffect(() => {
    textareaRef.current?.focus();
  }, [note.id]);

  function trackCursor() {
    const el = textareaRef.current;
    if (!el) return;
    setCursor(computeCursor(el.value, el.selectionStart ?? 0));
  }

  return (
    <div className="notes-editor">
      <input
        type="text"
        className="notes-title-input"
        value={note.title}
        onChange={(e) => onChange({ title: e.target.value })}
        placeholder="Title"
        aria-label="Note title"
      />
      <textarea
        ref={textareaRef}
        className="notes-textarea"
        data-word-wrap={wordWrap ? "on" : "off"}
        value={note.body}
        spellCheck={false}
        onChange={(e) => {
          onChange({ body: e.target.value });
          trackCursor();
        }}
        onKeyUp={trackCursor}
        onClick={trackCursor}
        onSelect={trackCursor}
        onKeyDown={(e) => {
          // Local Ctrl+S / Cmd+S handler — saves explicitly + notifies. The
          // schema-level accelerator interceptor in MenuBar.tsx fires global
          // schema items; "save" isn't in the schema, so we catch it here.
          if (
            (e.ctrlKey || e.metaKey) &&
            !e.shiftKey &&
            !e.altKey &&
            e.key.toLowerCase() === "s"
          ) {
            e.preventDefault();
            onSave();
          }
        }}
      />
      <div
        className="notes-statusbar"
        role="status"
        aria-label="Editor status"
      >
        <button
          type="button"
          className="notes-statusbar-toggle"
          onClick={onToggleWordWrap}
          aria-pressed={wordWrap}
        >
          Word wrap: {wordWrap ? "On" : "Off"}
        </button>
        <span>
          Ln {cursor.line}, Col {cursor.col}
        </span>
        <span>100%</span>
        <span>Windows (CRLF)</span>
        <span>UTF-8</span>
      </div>
    </div>
  );
}
