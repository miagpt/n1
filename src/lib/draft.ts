import { parse, type Project } from "../plan";

const KEY = "scopecut.draft.v2";

/** Читает локальный черновик. Испорченные данные удаляет, а не ломает экран. */
export function readDraft(): Project | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    return parse(JSON.parse(raw));
  } catch {
    try {
      localStorage.removeItem(KEY);
    } catch {}
    return null;
  }
}

/** Сохраняет черновик. false — браузер не даёт писать (приватный режим, квота). */
export function writeDraft(project: Project): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
