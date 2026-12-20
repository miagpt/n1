/**
 * Запуск Chromium для e2e-тестов.
 *
 * В песочнице нет системного Chromium, поэтому используется браузер из
 * @sparticuz/chromium. Ему нужны библиотеки NSS/NSPR, которые лежат в
 * al2023.tar.br: распаковываем их и перезапускаем тест с LD_LIBRARY_PATH.
 * На машине с системным Chromium это просто лишний шаг, а не ошибка.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import zlib from "node:zlib";

const ENV = "SCOPECUT_CHROMIUM_LIBS";
const archive = new URL(
  "../../node_modules/@sparticuz/chromium/bin/al2023.tar.br",
  import.meta.url,
);

export function ensureLibs() {
  if (process.env[ENV]) return;
  const dir = join(tmpdir(), "scopecut-chromium-libs");
  const lib = join(dir, "lib");
  if (!fs.existsSync(join(lib, "libnss3.so"))) {
    mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(archive)) {
      throw new Error(
        "Нет node_modules/@sparticuz/chromium — выполните npm ci",
      );
    }
    const tar = zlib.brotliDecompressSync(fs.readFileSync(archive));
    const result = spawnSync("tar", ["xf", "-", "-C", dir], { input: tar });
    if (result.status !== 0)
      throw new Error("Не удалось распаковать библиотеки Chromium");
  }
  const child = spawnSync(process.execPath, process.argv.slice(1), {
    stdio: "inherit",
    env: {
      ...process.env,
      [ENV]: lib,
      LD_LIBRARY_PATH: [lib, process.env.LD_LIBRARY_PATH]
        .filter(Boolean)
        .join(":"),
    },
  });
  process.exit(child.status ?? 1);
}

export async function launch() {
  const { chromium } = await import("playwright");
  const bundled = (await import("@sparticuz/chromium")).default;
  return chromium.launch({
    args: bundled.args.filter((arg) => arg !== "--disable-web-security"),
    executablePath: await bundled.executablePath(),
  });
}
