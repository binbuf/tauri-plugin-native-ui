import { Store } from "@tauri-apps/plugin-store";

export interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface NotesState {
  notes: Note[];
  selectedId: string | null;
}

const STORE_PATH = "notes.json";
const KEY = "state";

let cached: Store | null = null;

async function getStore(): Promise<Store> {
  if (cached) return cached;
  cached = await Store.load(STORE_PATH, { defaults: {}, autoSave: 200 });
  return cached;
}

export async function loadState(): Promise<NotesState> {
  const store = await getStore();
  const v = await store.get<NotesState>(KEY);
  if (!v || !Array.isArray(v.notes)) {
    return { notes: [], selectedId: null };
  }
  return v;
}

export async function saveState(state: NotesState): Promise<void> {
  const store = await getStore();
  await store.set(KEY, state);
}

export function newNote(): Note {
  const now = Date.now();
  return {
    id: `note-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: "Untitled",
    body: "",
    createdAt: now,
    updatedAt: now,
  };
}
