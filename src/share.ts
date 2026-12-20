import { MAX_BYTES, parse, type Project, type Task } from "./plan.ts";

/**
 * Ссылка на план: #p=<base64url> от компактного JSON.
 * Работает без сервера, поэтому демо на GitHub Pages умеет делиться планом.
 */

const HASH_PREFIX = "#p=";
const VERSION = 1;

type Row = [string, string, number, number, string[]];
type Packed = [number, number, Row[]];

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error("Ссылка повреждена: не удалось прочитать данные");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Кодирует проверенный проект в компактный хеш ссылки. */
export function encodeShare(project: Project): string {
  const { budget, tasks } = parse(project);
  const packed: Packed = [
    VERSION,
    budget,
    tasks.map((t): Row => [t.id, t.title, t.hours, t.value, t.deps]),
  ];
  const json = JSON.stringify(packed);
  return toBase64Url(new TextEncoder().encode(json));
}

/** Декодирует хеш ссылки; бросает понятную ошибку на испорченных данных. */
export function decodeShare(value: string): Project {
  const payload = value.startsWith(HASH_PREFIX)
    ? value.slice(HASH_PREFIX.length)
    : value.replace(/^#?/, "");
  if (!payload) throw new Error("Ссылка пуста");
  if (payload.length > MAX_BYTES)
    throw new Error("Ссылка слишком длинная: сократите проект");
  let parsed: unknown;
  try {
    const text = new TextDecoder().decode(fromBase64Url(payload));
    parsed = JSON.parse(text);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Ссылка"))
      throw error;
    throw new Error("Ссылка повреждена: ожидаемые данные не найдены");
  }
  if (!Array.isArray(parsed) || parsed.length !== 3)
    throw new Error("Ссылка повреждена: неверный формат");
  const [version, budget, tasks] = parsed as unknown[];
  if (version !== VERSION)
    throw new Error("Ссылка создана несовместимой версией ScopeCut");
  if (!Array.isArray(tasks)) throw new Error("Ссылка повреждена: нет задач");
  const project = {
    budget,
    tasks: tasks.map((row) => {
      if (!Array.isArray(row) || row.length !== 5)
        throw new Error("Ссылка повреждена: неверная задача");
      const [id, title, hours, value, deps] = row;
      return { id, title, hours, value, deps } as Task;
    }),
  };
  return parse(project);
}

/** Достаёт проект из location.hash. Возвращает null, если ссылки нет. */
export function readShare(hash: string): Project | null {
  if (!hash?.startsWith(HASH_PREFIX)) return null;
  return decodeShare(hash);
}

/** Полная ссылка на план для текущей страницы. */
export function shareUrl(
  location: { origin: string; pathname: string },
  project: Project,
) {
  return `${location.origin}${location.pathname}${HASH_PREFIX}${encodeShare(project)}`;
}
