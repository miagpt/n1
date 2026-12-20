import type { NextConfig } from "next";

/**
 * Одна кодовая база, два режима:
 * - обычный (Node + PostgreSQL): `npm run build` / `npm start`;
 * - статический экспорт для GitHub Pages: `npm run build:static`
 *   (серверные маршруты /api при этом временно исключаются из сборки).
 */
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");
const staticBuild = process.env.NEXT_PUBLIC_STATIC === "1";

const nextConfig: NextConfig = {
  output: staticBuild ? "export" : undefined,
  basePath: basePath || undefined,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  trailingSlash: staticBuild,
};

export default nextConfig;
