# Публикация ScopeCut

Два независимых пути: статическое демо на GitHub Pages (без сервера) и полный
Node-сервер с PostgreSQL.

## 1. GitHub Pages (демо)

Сборка и публикация делает workflow `.github/workflows/pages.yml`:

1. `npm ci`;
2. `npm run lint`, `npm run typecheck`, `npm run test:domain`;
3. `npm run build:static` с `STATIC_BASE_PATH=/<имя-репозитория>`;
4. артефакт `out/` публикуется через `actions/deploy-pages`.

Разовая настройка в репозитории: **Settings → Pages → Build and deployment →
Source: GitHub Actions**. После этого каждый push в `main` (и в ветку, указанную в
workflow) обновляет демо: `https://<owner>.github.io/<repo>/`.

Проверка после публикации:

```bash
curl -fsS https://<owner>.github.io/<repo>/ | grep -o ScopeCut
curl -s  https://<owner>.github.io/<repo>/nonexistent -o /dev/null -w '%{http_code}\n'  # 404
```

В инкогнито: 40 ч → 50 баллов и 6 задач, «Поделиться» даёт ссылку, после перезагрузки
черновик сохраняется, «Удалить все данные» очищает.

Если деплой падает с «not allowed to deploy to github-pages», значит у окружения
`github-pages` включена политика ветвей (по умолчанию разрешён только `main`).
Два выхода: добавить рабочую ветку в **Settings → Environments → github-pages →
Deployment branches and tags** либо публиковать без привязки к окружению — так и
сделано в `.github/workflows/pages.yml`, чтобы демо обновлялось из рабочей ветки.

Особенности статической сборки:

- `basePath` (`STATIC_BASE_PATH`) должен совпадать с именем репозитория, иначе
  ассеты 404; для пользовательского домена или репозитория `<owner>.github.io`
  задайте пустой `STATIC_BASE_PATH`.
- `out/.nojekyll` создаётся скриптом: без него Pages не отдаёт `_next/`.
- `out/404.html` отдаётся на неизвестных адресах.
- `NEXT_PUBLIC_SITE_URL` задаёт canonical/Open Graph; в workflow он собирается из
  owner и имени репозитория.
- Кэш service worker обновляется при каждом деплое (версия = хеш списка файлов).

## 2. Полный режим: Node + PostgreSQL

Нужны Node 22.6+, пустая PostgreSQL и переменная `DATABASE_URL` (единственная
обязательная настройка приложения).

```bash
npm ci
npx drizzle-kit migrate                      # создаёт таблицу scopecut_plans
npm run build
DATABASE_URL=... npm start                   # слушает 3000
```

Проверки:

```bash
curl -s "$BASE_URL/api/health"               # {"ok":true,"storage":"postgres"}
BASE_URL="$BASE_URL" npm run test:api        # CRUD, сессии, лимиты
```

Для Vercel: импорт репозитория → фреймворк Next.js определится сам → добавьте
`DATABASE_URL` в Environment Variables (Production) → deploy. Миграции применяются
отдельно, из защищённой оболочки: `npx drizzle-kit migrate` с production-строкой.

Для любого другого хостинга: процесс `npm start` за TLS-прокси, `/api/health` как
health-check. Пул соединений создаётся лениво, поэтому отсутствие `DATABASE_URL`
не ломает сборку — API просто отвечает 503.

## Что важно знать про хранение

- Один снимок на браузер: ключ — SHA-256 от случайного HttpOnly-cookie
  (`__Host-scope` в production, `scope` в dev), срок годности год.
- Потеря cookie = потеря серверного снимка; восстановления по аккаунту нет.
- Забытые записи автоматически не удаляются — на публичном стенде настройте
  политику очистки (`delete from scopecut_plans where ...`) и лимиты расходов.
- Rate limiting не реализован: перед открытым трафиком включите его на прокси/CDN.
- В демо на Pages серверного хранения нет вообще.

## Откат

- Страницы: предыдущий успешный run workflow → «Re-run all jobs» после
  `git revert` коммита; артефакт неизменяем, поэтому можно переключиться на
  предыдущий успешный деплой через историю Actions.
- Сервер: предыдущий deployment (Vercel → Deployments → Promote to Production) или
  предыдущий образ. Схему не откатывайте разрушительно: сначала резервная копия,
  затем исправляющая миграция.
