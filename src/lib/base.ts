/** Настройки сборки: базовый путь GitHub Pages, статический режим, ссылки. */

const raw = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** Префикс публикации без завершающего слэша (например, "/n1"). */
export const basePath = raw.replace(/\/+$/, "");

/** true для статической сборки: серверного хранилища нет, данные в браузере. */
export const staticBuild = process.env.NEXT_PUBLIC_STATIC === "1";

export const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || "https://miagpt.github.io/n1";

export const repoUrl =
  process.env.NEXT_PUBLIC_REPO_URL || "https://github.com/miagpt/n1";
