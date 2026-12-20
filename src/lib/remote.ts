import type { Project, Solution } from "../plan";

/** Клиент серверного снимка плана. В статической сборке не используется. */

export class RemoteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "RemoteError";
  }
}

const TIMEOUT = 10_000;

function signal() {
  return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
    ? AbortSignal.timeout(TIMEOUT)
    : undefined;
}

async function call(
  method: "GET" | "PUT" | "DELETE",
  body?: Project,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch("/api/plan", {
      method,
      headers: {
        "x-scope": "1",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
      signal: signal(),
    });
  } catch {
    throw new RemoteError("Сервер не отвечает", 0);
  }
  if (!response.ok) {
    let detail = "";
    try {
      const data = (await response.json()) as { error?: string } | null;
      detail = data?.error || "";
    } catch {}
    throw new RemoteError(detail || "Ошибка сервера", response.status);
  }
  try {
    return await response.json();
  } catch {
    throw new RemoteError("Сервер вернул неожиданный ответ", response.status);
  }
}

/** Последний сохранённый план или null, если снимка нет. */
export async function loadPlan(): Promise<Project | null> {
  const data = await call("GET");
  return (data as Project | null) ?? null;
}

export async function savePlan(project: Project): Promise<Solution> {
  return (await call("PUT", project)) as Solution;
}

export async function deletePlan(): Promise<void> {
  await call("DELETE");
}
