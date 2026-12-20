import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * Ленивое подключение к PostgreSQL: без DATABASE_URL сборка и статическая
 * версия работают, а API отвечает 503 вместо падения при импорте модуля.
 */

const globalForDb = globalThis as typeof globalThis & {
  __scopecutPool?: Pool;
  __scopecutDb?: NodePgDatabase;
};

export function databaseUrl(): string {
  return process.env.DATABASE_URL?.trim() || "";
}

export function getDb(): NodePgDatabase {
  const url = databaseUrl();
  if (!url)
    throw new Error("DATABASE_URL не задан: серверное хранилище недоступно");
  if (!globalForDb.__scopecutDb) {
    const pool =
      globalForDb.__scopecutPool ??
      new Pool({
        connectionString: url,
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 5_000,
      });
    pool.on("error", () => {
      // Простаивающее соединение может закрыться на стороне БД — пул переподключится.
    });
    globalForDb.__scopecutPool = pool;
    globalForDb.__scopecutDb = drizzle(pool);
  }
  return globalForDb.__scopecutDb;
}
