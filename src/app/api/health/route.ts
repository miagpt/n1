import { sql } from "drizzle-orm";
import { databaseUrl, getDb } from "@/db";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  if (!databaseUrl())
    return Response.json(
      { ok: false, storage: "unconfigured" },
      { status: 503, headers },
    );
  try {
    await getDb().execute(sql`select 1`);
    return Response.json({ ok: true, storage: "postgres" }, { headers });
  } catch {
    return Response.json(
      { ok: false, storage: "error" },
      { status: 500, headers },
    );
  }
}
