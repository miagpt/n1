/**
 * Тест серверного хранилища. Нужен запущенный сервер и PostgreSQL:
 *
 *   DATABASE_URL=... npx drizzle-kit migrate
 *   DATABASE_URL=... npm run build && DATABASE_URL=... npm start
 *   BASE_URL=http://localhost:3000 npm run test:api
 */
import assert from "node:assert/strict";

const base = process.env.BASE_URL || "http://localhost:3000";
let cookie = "";

const project = {
  budget: 2,
  tasks: [{ id: "TEST", title: "TEST", hours: 2, value: 3, deps: [] }],
};

async function call(
  method,
  body,
  session = cookie,
  status = 200,
  headers = {},
) {
  const response = await fetch(base + "/api/plan", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "x-scope": "1",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(session ? { cookie: session } : {}),
      ...headers,
    },
  });
  assert.equal(
    response.status,
    status,
    `${method} → ${response.status}, ждали ${status}`,
  );
  const setCookie = response.headers.get("set-cookie");
  if (!cookie && setCookie?.includes("scope=") && !setCookie.includes("Max-Age=0"))
    cookie = setCookie.split(";")[0];
  return response.json();
}

const health = await fetch(base + "/api/health").then((r) => r.json());
assert.deepEqual(health, { ok: true, storage: "postgres" });

// Защита от CSRF и проверка тела запроса.
await fetch(base + "/api/plan", {
  method: "PUT",
  body: JSON.stringify(project),
  headers: { "Content-Type": "application/json" },
}).then((r) => assert.equal(r.status, 403));

await fetch(base + "/api/plan", {
  method: "PUT",
  body: JSON.stringify(project),
  headers: { "x-scope": "1", "Content-Type": "text/plain" },
}).then((r) => assert.equal(r.status, 415));

await fetch(base + "/api/plan", {
  method: "PUT",
  body: "x".repeat(262_145),
  headers: { "x-scope": "1", "Content-Type": "application/json" },
}).then((r) => assert.equal(r.status, 413));

await call("PUT", {}, undefined, 400);
await call("PUT", { budget: 2, tasks: [{ id: "A", title: "A", hours: 1, value: 1, deps: ["B"] }] }, undefined, 400);

// Основной сценарий: снимок на браузер.
assert.equal((await call("PUT", project)).value, 3);
assert.ok(cookie, "сервер должен выдать cookie");
const first = cookie;
try {
  await call("PUT", project);
  assert.deepEqual(await call("GET"), project);

  cookie = "";
  assert.equal(await call("GET"), null);

  await call("PUT", { ...project, budget: 3 });
  assert.notEqual(first, cookie, "новый браузер — новый владелец");
  assert.deepEqual(await call("GET", undefined, first), project);

  await call("DELETE");
  assert.deepEqual(await call("GET", undefined, first), project);

  project.budget = 4;
  await call("PUT", project, first);
  assert.deepEqual(await call("GET", undefined, first), project);
} finally {
  await call("DELETE", undefined, first);
  if (cookie) await call("DELETE");
}

assert.equal(await call("GET", undefined, first), null);
console.log("API: CRUD, cookie-сессии и лимиты — OK");
