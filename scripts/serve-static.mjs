#!/usr/bin/env node
/**
 * Локальный сервер для проверки статической сборки (out/) — с тем же
 * базовым путём, что и на GitHub Pages. Аналог `npx serve`, но без зависимостей.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(process.argv[2] || "out");
const basePath = (process.env.STATIC_BASE_PATH ?? "/n1").replace(/\/+$/, "");
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "0.0.0.0";

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

if (!existsSync(join(root, "index.html"))) {
  console.error(
    `Нет ${join(root, "index.html")}: сначала npm run build:static`,
  );
  process.exit(1);
}

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  let path = decodeURIComponent(url.pathname);

  if (!path.startsWith(`${basePath}/`) && path !== basePath) {
    res.writeHead(302, { Location: `${basePath}/` });
    res.end();
    return;
  }

  let rel = path.slice(basePath.length) || "/";
  if (rel.endsWith("/")) rel += "index.html";
  const file = join(root, normalize(rel).replace(/^(\.\.[/\\])+/, ""));
  const found = existsSync(file) && statSync(file).isFile();

  const send = (target, status) => {
    res.writeHead(status, {
      "Content-Type": types[extname(target)] || "application/octet-stream",
      "Cache-Control": status === 200 ? "no-cache" : "no-store",
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(target).pipe(res);
  };

  if (found) return send(file, 200);
  const notFound = join(root, "404.html");
  if (existsSync(notFound)) return send(notFound, 404);
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

server.listen(port, host, () => {
  console.log(
    `http://localhost:${port}${basePath}/ — статическая сборка из ${root}`,
  );
});
