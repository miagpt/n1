import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { databaseUrl, getDb } from "@/db";
import { plans } from "@/db/schema";
import { MAX_BYTES, parse, solve } from "@/plan";

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
}

function fail(message: string, status: number) {
  return json({ error: message }, status);
}

/** Один серверный снимок на браузер: владелец — хеш случайного cookie. */
async function handle(req: NextRequest) {
  const method = req.method;
  if (method !== "GET" && method !== "PUT" && method !== "DELETE")
    return fail("Метод не поддерживается", 405);

  // Простая защита от CSRF: изменение требует собственного заголовка,
  // который сторонний сайт не сможет отправить без CORS-предзапроса.
  if (method !== "GET" && req.headers.get("x-scope") !== "1")
    return fail("Нужен заголовок X-Scope: 1", 403);

  if (!databaseUrl())
    return fail("Серверное хранилище не настроено (DATABASE_URL)", 503);

  const secure = process.env.NODE_ENV === "production";
  const name = secure ? "__Host-scope" : "scope";
  const cookie = req.cookies.get(name)?.value;
  const token = cookie && uuid.test(cookie) ? cookie : randomUUID();
  const owner = createHash("sha256").update(token).digest("hex");
  const where = eq(plans.owner, owner);

  try {
    const db = getDb();

    if (method === "GET") {
      const [row] = await db
        .select({ project: plans.project })
        .from(plans)
        .where(where);
      return json(row?.project ?? null);
    }

    if (method === "DELETE") {
      await db.delete(plans).where(where);
      const response = json({ ok: true });
      response.cookies.set(name, "", {
        httpOnly: true,
        secure,
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
      return response;
    }

    const declared = Number(req.headers.get("content-length") || 0);
    if (declared > MAX_BYTES) return fail("Тело запроса больше 256 КиБ", 413);
    const type = req.headers.get("content-type") || "";
    if (!type.includes("application/json"))
      return fail("Ожидается Content-Type: application/json", 415);

    const reader = req.body?.getReader();
    if (!reader) return fail("Пустое тело запроса", 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) return fail("Тело запроса больше 256 КиБ", 413);
      chunks.push(value);
    }

    let project;
    try {
      const text = Buffer.concat(chunks).toString("utf8");
      project = parse(JSON.parse(text));
    } catch (error) {
      return fail(
        error instanceof Error ? error.message : "Некорректный JSON",
        400,
      );
    }

    // Сохраняем проверенный снимок и сразу возвращаем расчёт.
    const result = solve(project);
    await db
      .insert(plans)
      .values({ owner, project })
      .onConflictDoUpdate({ target: plans.owner, set: { project } });

    const response = json(result);
    response.cookies.set(name, token, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 31_536_000,
    });
    return response;
  } catch {
    return fail("Хранилище недоступно, попробуйте позже", 503);
  }
}

export { handle as GET, handle as PUT, handle as DELETE };
