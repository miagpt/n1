#!/usr/bin/env node
/**
 * Сборка демо для GitHub Pages.
 *
 * Next.js в режиме `output: export` не поддерживает серверные маршруты,
 * поэтому каталог src/app/api на время сборки убирается в сторону и
 * возвращается обратно даже при ошибке. После сборки в out/ добавляются
 * .nojekyll, манифест и service worker с точным списком файлов.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const basePath = (process.env.STATIC_BASE_PATH ?? "/n1").replace(/\/+$/, "");
const out = join(root, "out");
const apiDir = join(root, "src/app/api");
const stashRoot = join(root, ".static-stash");
const stash = join(stashRoot, "api");

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [relative(out, full)];
  });
}

function build() {
  const nextBin = join(root, "node_modules/next/dist/bin/next");
  if (!existsSync(nextBin)) {
    console.error("Не найден next: выполните npm ci");
    process.exit(1);
  }
  const result = spawnSync(process.execPath, [nextBin, "build"], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_STATIC: "1",
      NEXT_PUBLIC_BASE_PATH: basePath,
    },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

mkdirSync(stashRoot, { recursive: true });
rmSync(stash, { recursive: true, force: true });
if (existsSync(apiDir)) renameSync(apiDir, stash);

try {
  rmSync(out, { recursive: true, force: true });
  build();
} finally {
  if (existsSync(stash)) renameSync(stash, apiDir);
  rmSync(stashRoot, { recursive: true, force: true });
}

if (!existsSync(join(out, "index.html"))) {
  console.error("Экспорт не создал out/index.html — проверьте next.config.ts");
  process.exit(1);
}

// GitHub Pages: без .nojekyll не отдаёт каталоги, начинающиеся с _.
writeFileSync(join(out, ".nojekyll"), "");

const manifest = {
  name: "ScopeCut — планировщик релиза",
  short_name: "ScopeCut",
  description:
    "Соберите релиз под бюджет: часы, ценность и зависимости. Демо работает без сервера.",
  lang: "ru",
  dir: "ltr",
  start_url: "./",
  scope: "./",
  display: "standalone",
  background_color: "#f6f8fc",
  theme_color: "#4359ed",
  icons: [
    { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
  ],
};
writeFileSync(
  join(out, "manifest.webmanifest"),
  JSON.stringify(manifest, null, 2) + "\n",
);

// Офлайн: precache всех файлов сборки, навигация — сначала сеть.
const files = walk(out).filter(
  (file) => file !== "sw.js" && file !== ".nojekyll" && !file.endsWith(".map"),
);
const assets = files.map((file) =>
  file === "index.html"
    ? `${basePath}/`
    : `${basePath}/${file.replace(/\\/g, "/")}`,
);
if (!assets.includes(`${basePath}/`)) assets.unshift(`${basePath}/`);
const version = createHash("sha256")
  .update(assets.join("|"))
  .digest("hex")
  .slice(0, 12);

const sw = `/* Сгенерировано scripts/build-static.mjs — не редактируйте вручную. */
const CACHE = "scopecut-${version}";
const BASE = ${JSON.stringify(basePath)};
const ASSETS = ${JSON.stringify(assets, null, 2)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(ASSETS.map((url) => cache.add(url).catch(() => {})));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (url.pathname !== BASE && !url.pathname.startsWith(BASE + "/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          return (
            (await caches.match(BASE + "/")) ||
            (await caches.match(BASE + "/index.html")) ||
            Response.error()
          );
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const hit = await caches.match(request);
      if (hit) return hit;
      try {
        const response = await fetch(request);
        if (response.ok && url.pathname.startsWith(BASE + "/_next/static/")) {
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return Response.error();
      }
    })(),
  );
});
`;
writeFileSync(join(out, "sw.js"), sw);

// Копия 404.html нужна, потому что Next пишет её только при наличии not-found.
if (!existsSync(join(out, "404.html")))
  copyFileSync(join(out, "index.html"), join(out, "404.html"));

const bytes = walk(out).reduce(
  (total, file) => total + statSync(join(out, file)).size,
  0,
);
console.log(
  `\nСтатическая сборка готова: out/ · ${files.length + 2} файлов · ${(
    bytes /
    1024 /
    1024
  ).toFixed(1)} МБ · basePath ${basePath || "(корень)"}`,
);
console.log("Локальный просмотр: npm run serve");
